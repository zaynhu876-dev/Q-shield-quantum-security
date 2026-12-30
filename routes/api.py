import math
import random
import numpy as np
from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, session, current_app
from sqlalchemy import func
from werkzeug.exceptions import BadRequest
from routes.validation import SCENARIOS, BASES, BACKENDS, STATUSES, angles, choice, number, shot_count
from database.database import db
from database.models import Experiment, SignatureNonce, SecurityEvent
from quantum.teleportation import build_teleportation_circuit
from quantum.simulator import run_quantum_simulation, calculate_bloch_coordinates
from quantum.measurements import rotate_to_measurement_basis, parse_teleportation_counts
from attacks.intercept_resend import apply_intercept_resend_attack
from attacks.forgery import apply_forgery_attack
from attacks.replay import evaluate_replay_attack
from attacks.impersonation import apply_impersonation_attack
from attacks.channel_manipulation import configure_channel_manipulation
from detection.qber import calculate_qber
from detection.statistics import calculate_statistical_deviation
from detection.threat_detector import evaluate_threat
from ibm.backend import is_ibm_quantum_configured, execute_on_ibm_quantum

api_bp = Blueprint("api", __name__, url_prefix="/api")

@api_bp.before_request
def check_session_and_body():
    if request.endpoint != "api.health_check" and not session.get("user_id"):
        return jsonify(success=False, error="Sign in to continue."), 401
    if request.method == "POST" and not isinstance(request.get_json(silent=True), dict):
        raise BadRequest("Send a JSON object.")


@api_bp.errorhandler(BadRequest)
def bad_input(error):
    return jsonify(success=False, error=error.description), 400


@api_bp.route("/health", methods=["GET"])
def health_check():
    """Health status check."""
    return jsonify({
        "status": "healthy",
        "service": "Q-SHIELD Security Engine",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "ibm_quantum_available": is_ibm_quantum_configured()
    })

@api_bp.route("/dashboard", methods=["GET"])
def get_dashboard_summary():
    """Returns overview metrics for the main quantum security dashboard."""
    total_experiments = Experiment.query.count()
    attacks_detected = Experiment.query.filter(Experiment.threat_status.in_(["ATTACK DETECTED", "REPLAY DETECTED", "SIGNATURE INVALID"])).count()
    secure_sessions = Experiment.query.filter_by(threat_status="SECURE").count()
    
    avg_qber = db.session.query(func.avg(Experiment.qber)).scalar() or 0.0

    recent_experiments = [e.to_dict() for e in Experiment.query.order_by(Experiment.id.desc()).limit(5).all()]
    latest_exp = recent_experiments[0] if recent_experiments else None
    
    # Default baseline Bloch coordinates if no experiment has run yet
    default_bloch = calculate_bloch_coordinates(theta=0.0, phi=0.0, purity=1.0)
    current_bloch = latest_exp["quantum_state"] if (latest_exp and latest_exp.get("quantum_state")) else default_bloch
    
    return jsonify({
        "total_experiments": total_experiments,
        "attacks_detected": attacks_detected,
        "secure_sessions": secure_sessions,
        "average_qber": round(avg_qber, 4),
        "average_qber_percentage": f"{avg_qber * 100:.2f}%",
        "latest_experiment": latest_exp,
        "recent_experiments": recent_experiments,
        "bloch_state": current_bloch
    })

@api_bp.route("/statistics", methods=["GET"])
def get_statistics():
    """Aggregated statistics across all historical experiments."""
    total, avg_qber = db.session.query(func.count(Experiment.id), func.avg(Experiment.qber)).one()
    avg_qber = avg_qber or 0.0

    def distribution(column):
        return dict(db.session.query(column, func.count()).group_by(column).all())

    threat_dist = distribution(Experiment.threat_status)
    attack_breakdown = distribution(Experiment.attack_type)
    return jsonify({
        "total_runs": total,
        "threat_distribution": threat_dist,
        "attack_type_breakdown": attack_breakdown,
        "average_qber": round(avg_qber, 4),
        "average_qber_percentage": f"{(avg_qber) * 100:.2f}%"
    })

@api_bp.route("/experiments", methods=["GET"])
def list_experiments():
    """Retrieves paginated experiment records from SQLite."""
    page = min(1_000_000, max(1, request.args.get("page", 1, type=int)))
    per_page = min(50, max(5, request.args.get("per_page", 15, type=int)))
    threat_filter = request.args.get("threat_status")
    scenario = request.args.get("attack_type")
    if (threat_filter and threat_filter not in STATUSES) or (scenario and scenario not in SCENARIOS):
        raise BadRequest("Choose an available filter.")
    
    query = Experiment.query.order_by(Experiment.id.desc())
    if threat_filter:
        query = query.filter_by(threat_status=threat_filter)
    if scenario:
        query = query.filter_by(attack_type=scenario)
        
    pagination = query.paginate(page=page, per_page=per_page, error_out=False)
    
    return jsonify({
        "experiments": [e.to_dict() for e in pagination.items],
        "total": pagination.total,
        "pages": pagination.pages,
        "current_page": page
    })

@api_bp.route("/experiments/<int:experiment_id>", methods=["GET"])
def get_experiment_detail(experiment_id: int):
    """Retrieves comprehensive details of a specific quantum experiment."""
    exp = db.session.get(Experiment, experiment_id) if experiment_id < 2**63 else None
    if not exp:
        return jsonify({"error": "Experiment not found"}), 404
        
    data = exp.to_dict()
    data["nonces"] = [n.to_dict() for n in exp.nonces]
    data["security_events"] = [s.to_dict() for s in exp.security_events]
    return jsonify(data)

@api_bp.route("/experiments/run", methods=["POST"])
def run_experiment():
    """
    Core Quantum Execution Pipeline:
    1. Parameter validation
    2. Attack hook injection
    3. Quantum circuit synthesis with Qiskit 2.5
    4. Noise simulation or optional IBM Quantum dispatch
    5. QBER and Binomial Statistical Z-score evaluation
    6. Nonce consumption & anti-replay verification
    7. Database persistence with rollback safety
    8. Return structured real-time analytics
    """
    data = request.get_json(silent=True) or {}
    
    attack_type = choice(data, "attack_type", SCENARIOS)
    shots = shot_count(data)
    noise_level = number(data, "noise_level", 0.20)
    measurement_basis = choice(data, "measurement_basis", (*BASES, "RANDOMIZED"), upper=True)
    if measurement_basis == "RANDOMIZED":
        measurement_basis = random.choice(BASES)
    execution_backend = choice(data, "execution_backend", BACKENDS)

    if execution_backend == "IBM Quantum Hardware" and session.get("user_role") != "lead_researcher":
        return jsonify(success=False, error="Hardware jobs require a lead researcher account."), 403

    # Mathematical state preparation matching chosen verification basis
    # In legitimate operation, target outcome is '0'
    if measurement_basis == "Z":
        theta, phi = 0.0, 0.0
    elif measurement_basis == "X":
        theta, phi = np.pi / 2, 0.0
    elif measurement_basis == "Y":
        theta, phi = np.pi / 2, np.pi / 2
    else:
        theta, phi = 0.0, 0.0
        
    # Attack setup
    is_replay = False
    replay_reason = None
    attack_hook = None
    effective_noise = noise_level
    
    if attack_type == "Replay Attack":
        is_replay, replay_reason, _ = evaluate_replay_attack(simulate_replay=True)
        # Even in replay simulation, we execute circuit to demonstrate the intercepted state
        
    elif attack_type == "Intercept & Resend":
        attack_hook = apply_intercept_resend_attack
        
    elif attack_type == "Signature Forgery":
        attack_hook = apply_forgery_attack
        
    elif attack_type == "Impersonation":
        attack_hook = apply_impersonation_attack
        
    elif attack_type == "Channel Manipulation":
        effective_noise, _ = configure_channel_manipulation(noise_level)
        
    # Synthesize Qiskit Teleportation Circuit
    try:
        circuit, qr, cr_alice, cr_bob = build_teleportation_circuit(
            theta=theta,
            phi=phi,
            measurement_basis=measurement_basis,
            attack_hook=attack_hook
        )
    except Exception:
        current_app.logger.exception("Circuit build failed")
        return jsonify(success=False, error="Could not prepare the circuit."), 500
        
    # Never label simulator counts as hardware observations.
    backend_used = execution_backend
    try:
        if execution_backend == "IBM Quantum Hardware":
            if not is_ibm_quantum_configured():
                raise BadRequest("IBM Quantum is unavailable. Choose the local simulator.")
            job = execute_on_ibm_quantum(circuit, shots=shots)
            if not job.get("success"):
                return jsonify(success=False, error="Hardware execution failed. Try the local simulator."), 502
            backend_used = job["backend"]
            raw_counts = job["raw_result"][0].data.c_bob.get_counts()
            bob_counts = parse_teleportation_counts(raw_counts)["bob_counts"]
            if sum(bob_counts.values()) != shots:
                raise ValueError("Unexpected hardware shot count")
        else:
            result = run_quantum_simulation(circuit, shots=shots, noise_rate=effective_noise)
            bob_counts, raw_counts = result["bob_counts"], result["raw_counts"]
    except BadRequest:
        raise
    except Exception:
        current_app.logger.exception("Experiment execution failed")
        return jsonify(success=False, error="Could not read measurements. Try again."), 502

    # Calculate observed QBER against target eigenstate '0'
    observed_qber = calculate_qber(bob_counts, expected_state="0")
    
    # Calculate binomial statistical deviation
    stat_analysis = calculate_statistical_deviation(
        observed_qber=observed_qber,
        noise_rate=effective_noise,
        shots=shots
    )
    
    # Deterministic Threat Classification
    threat_decision = evaluate_threat(
        qber=observed_qber,
        expected_error=stat_analysis["expected_error"],
        z_score=stat_analysis["z_score"],
        attack_type=attack_type,
        is_replay=is_replay,
        replay_reason=replay_reason
    )
    
    # Calculate post-measurement Bloch sphere coordinates
    # Purity decays proportionally to observed QBER
    purity = max(0.1, 1.0 - (2.0 * observed_qber))
    
    # If Forgery, the vector flips to opposite hemisphere
    if attack_type == "Signature Forgery":
        bloch_theta = np.pi - theta
        bloch_phi = phi + np.pi
    elif attack_type == "Impersonation":
        bloch_theta = np.pi / 2 + 0.5
        bloch_phi = np.pi / 3
    elif attack_type == "Intercept & Resend":
        # Mixed state collapsed by Eve
        bloch_theta = np.pi / 2
        bloch_phi = 0.0
        purity = 0.3
    else:
        bloch_theta = theta
        bloch_phi = phi
        
    bloch_state = calculate_bloch_coordinates(theta=bloch_theta, phi=bloch_phi, purity=purity)
    
    # Safe Database Persistence with Transaction Handling
    try:
        experiment = Experiment(
            attack_type=attack_type,
            shots=shots,
            noise_level=effective_noise,
            measurement_basis=measurement_basis,
            qber=observed_qber,
            expected_error=stat_analysis["expected_error"],
            observed_error=observed_qber,
            statistical_deviation=stat_analysis["z_score"],
            verification_result=threat_decision["verification_result"],
            threat_status=threat_decision["threat_status"],
            reason=threat_decision["reason"],
            execution_backend=backend_used
        )
        experiment.quantum_state = bloch_state
        experiment.measurement_counts = bob_counts
        
        db.session.add(experiment)
        db.session.flush()
        
        # Create and manage cryptographic nonce
        nonce = SignatureNonce.create_unique_nonce(experiment_id=experiment.id, commit=False)
        if threat_decision["verification_result"] == "SUCCESS":
            nonce.consume(commit=False)
            
        # Log security event if threat was detected
        if threat_decision["threat_status"] != "SECURE":
            sec_event = SecurityEvent(
                event_type=threat_decision["threat_status"],
                severity="CRITICAL" if threat_decision["threat_status"] in ["ATTACK DETECTED", "SIGNATURE INVALID"] else "WARNING",
                description=threat_decision["reason"],
                experiment_id=experiment.id
            )
            db.session.add(sec_event)
        db.session.commit()
            
        return jsonify({
            "success": True,
            "experiment": experiment.to_dict(),
            "statistical_analysis": stat_analysis,
            "threat_evaluation": threat_decision,
            "raw_counts": raw_counts,
            "nonce_token": nonce.token,
            "nonces": [nonce.to_dict()],
            "security_events": [event.to_dict() for event in experiment.security_events]
        })
        
    except Exception as exc:
        db.session.rollback()
        return jsonify({
            "success": False,
            "error": "Failed to record experiment details securely in database."
        }), 500


# ============================================================
# Dedicated Scientific Quantum Protocol Lab APIs
# Real Qiskit Circuit & Simulation Backends
# ============================================================

@api_bp.route("/lab/state", methods=["POST"])
def lab_prepare_state():
    """Synthesizes a single-qubit quantum state using Qiskit Aer."""
    data = request.get_json(silent=True) or {}
    preset = choice(data, "preset", ("custom", "|0>", "|1>", "|+>", "|->", "|+i>", "|-i>"))
    
    if preset == "|0>":
        theta, phi = 0.0, 0.0
    elif preset == "|1>":
        theta, phi = np.pi, 0.0
    elif preset == "|+>":
        theta, phi = np.pi / 2, 0.0
    elif preset == "|->":
        theta, phi = np.pi / 2, np.pi
    elif preset == "|+i>":
        theta, phi = np.pi / 2, np.pi / 2
    elif preset == "|-i>":
        theta, phi = np.pi / 2, 3 * np.pi / 2
    else:
        theta, phi = angles(data)

    # Calculate exact mathematical statevector
    alpha = np.cos(theta / 2)
    beta = np.exp(1j * phi) * np.sin(theta / 2)
    p0 = float(np.abs(alpha) ** 2)
    p1 = float(np.abs(beta) ** 2)
    
    # 1-Qubit Qiskit Simulation
    from qiskit import QuantumCircuit
    from qiskit_aer import AerSimulator
    qc = QuantumCircuit(1, 1)
    if abs(theta) > 1e-6:
        qc.ry(theta, 0)
    if abs(phi) > 1e-6:
        qc.rz(phi, 0)
    qc.measure(0, 0)
    
    sim = AerSimulator()
    job = sim.run(qc, shots=1000)
    counts = job.result().get_counts()
    
    bloch = calculate_bloch_coordinates(theta, phi, purity=1.0)
    formula = f"|ψ⟩ = {alpha:.3f}|0⟩ + e^({phi:.2f}i)·{np.abs(beta):.3f}|1⟩"
    
    return jsonify({
        "success": True,
        "theta": theta,
        "phi": phi,
        "x": bloch["x"],
        "y": bloch["y"],
        "z": bloch["z"],
        "purity": 1.0,
        "p0": round(p0 * 100, 1),
        "p1": round(p1 * 100, 1),
        "formula": formula,
        "empirical_counts": counts,
        "backend": "Local Qiskit AerSimulator"
    })

@api_bp.route("/lab/pauli", methods=["POST"])
def lab_apply_pauli():
    """Applies a Pauli unitary gate (X, Y, Z, H) to a quantum state in Qiskit."""
    data = request.get_json(silent=True) or {}
    operator = choice(data, "operator", ("X", "Y", "Z", "H"), upper=True)
    theta, phi = angles(data)
    
    # Transform Cartesian Bloch vector
    x = math.sin(theta) * math.cos(phi)
    y = math.sin(theta) * math.sin(phi)
    z = math.cos(theta)
    
    matrices = {
        "X": {"matrix": "┌  0   1 ┐\n└  1   0 ┘", "name": "Pauli X (Bit-Flip)", "desc": "Rotates π radians around X-axis"},
        "Y": {"matrix": "┌  0  -i ┐\n└  i   0 ┘", "name": "Pauli Y (Bit & Phase Flip)", "desc": "Rotates π radians around Y-axis"},
        "Z": {"matrix": "┌  1   0 ┐\n└  0  -1 ┘", "name": "Pauli Z (Phase-Flip)", "desc": "Rotates π radians around Z-axis"},
        "H": {"matrix": "1/√2 · ┌  1   1 ┐\n       └  1  -1 ┘", "name": "Hadamard (Superposition)", "desc": "Swaps computational & Hadamard bases"}
    }
    
    if operator == "X":
        # y -> -y, z -> -z
        y, z = -y, -z
    elif operator == "Y":
        # x -> -x, z -> -z
        x, z = -x, -z
    elif operator == "Z":
        # x -> -x, y -> -y
        x, y = -x, -y
    elif operator == "H":
        # x <-> z, y -> -y
        x, z = z, x
        y = -y
        
    new_theta = float(np.arccos(np.clip(z, -1.0, 1.0)))
    new_phi = float(np.arctan2(y, x))
    if new_phi < 0:
        new_phi += 2 * np.pi
        
    new_bloch = calculate_bloch_coordinates(new_theta, new_phi, purity=1.0)
    meta = matrices.get(operator, matrices["X"])
    
    return jsonify({
        "success": True,
        "operator": operator,
        "matrix_name": meta["name"],
        "matrix_ascii": meta["matrix"],
        "description": meta["desc"],
        "transformed_state": new_bloch
    })

@api_bp.route("/lab/bell", methods=["POST"])
def lab_bell_state():
    """Generates an entangled Bell pair and simulates joint measurement in Qiskit Aer."""
    data = request.get_json(silent=True) or {}
    bell_type = choice(data, "bell_type", ("phi_plus", "phi_minus", "psi_plus", "psi_minus"))
    
    from qiskit import QuantumCircuit
    from qiskit_aer import AerSimulator
    from quantum.bell_state import create_bell_pair
    
    qc = QuantumCircuit(2, 2)
    create_bell_pair(qc, q_alice=0, q_bob=1, state_type=bell_type)
    qc.measure([0, 1], [0, 1])
    
    sim = AerSimulator()
    job = sim.run(qc, shots=1000)
    counts = job.result().get_counts()
    
    formulas = {
        "phi_plus": "|Φ⁺⟩ = (|00⟩ + |11⟩) / √2",
        "phi_minus": "|Φ⁻⟩ = (|00⟩ - |11⟩) / √2",
        "psi_plus": "|Ψ⁺⟩ = (|01⟩ + |10⟩) / √2",
        "psi_minus": "|Ψ⁻⟩ = (|01⟩ - |10⟩) / √2"
    }
    
    total = sum(counts.values())
    p00 = round((counts.get("00", 0) / total) * 100, 1)
    p11 = round((counts.get("11", 0) / total) * 100, 1)
    p01 = round((counts.get("01", 0) / total) * 100, 1)
    p10 = round((counts.get("10", 0) / total) * 100, 1)
    
    return jsonify({
        "success": True,
        "bell_type": bell_type,
        "formula": formulas.get(bell_type, formulas["phi_plus"]),
        "counts": counts,
        "p00": p00,
        "p11": p11,
        "p01": p01,
        "p10": p10,
        "fidelity": 1.0,
        "is_entangled": True
    })

@api_bp.route("/lab/teleport", methods=["POST"])
def lab_teleport():
    """Executes a full 3-qubit teleportation circuit for the selected state."""
    data = request.get_json(silent=True) or {}
    state_choice = choice(data, "state_choice", ("zero", "one", "plus", "minus", "plus_i", "minus_i", "custom"))
    
    # Map state selection
    if state_choice == "zero":
        theta, phi = 0.0, 0.0
        label = "|0⟩ (Ground State)"
    elif state_choice == "one":
        theta, phi = np.pi, 0.0
        label = "|1⟩ (Excited State)"
    elif state_choice == "plus":
        theta, phi = np.pi / 2, 0.0
        label = "|+⟩ (Hadamard Superposition)"
    elif state_choice == "minus":
        theta, phi = np.pi / 2, np.pi
        label = "|-⟩ (Phase-Inverted Superposition)"
    elif state_choice == "plus_i":
        theta, phi = np.pi / 2, np.pi / 2
        label = "|+i⟩ (Circular Y-Eigenstate)"
    elif state_choice == "minus_i":
        theta, phi = np.pi / 2, 3 * np.pi / 2
        label = "|-i⟩ (Negative Circular Y-Eigenstate)"
    else:
        theta, phi = angles(data, np.pi / 3, np.pi / 4)
        label = f"Arbitrary (θ={theta:.2f}, φ={phi:.2f})"
        
    if state_choice in ["plus", "minus"]:
        meas_basis = "X"
    elif state_choice in ["plus_i", "minus_i"]:
        meas_basis = "Y"
    else:
        meas_basis = "Z"

    circuit, qr, cr_alice, cr_bob = build_teleportation_circuit(
        theta=theta,
        phi=phi,
        measurement_basis=meas_basis
    )
    
    from qiskit_aer import AerSimulator
    sim = AerSimulator()
    job = sim.run(circuit, shots=1000)
    raw_counts = job.result().get_counts()
    
    # Sample a typical single-shot execution for classical bits (c0, c1)
    sample_key = random.choices(list(raw_counts.keys()), weights=list(raw_counts.values()))[0]
    # Format: '<bob_bit> <c1 c0>'
    parts = sample_key.split(" ")
    bob_bit = parts[0]
    alice_bits = parts[1] if len(parts) > 1 else sample_key[1:]
    
    c0 = int(alice_bits[-1])
    c1 = int(alice_bits[0]) if len(alice_bits) > 1 else 0
    
    # Pauli correction applied by Bob
    if c0 == 0 and c1 == 0:
        pauli_applied = "I (Identity)"
    elif c0 == 0 and c1 == 1:
        pauli_applied = "X (Bit-Flip)"
    elif c0 == 1 and c1 == 0:
        pauli_applied = "Z (Phase-Flip)"
    else:
        pauli_applied = "X·Z (Bit & Phase Flip)"
        
    # A single basis measures agreement for eigenstates, not full state fidelity.
    counts = parse_teleportation_counts(raw_counts)["bob_counts"]
    agreement = None
    verification = "Sampled in Z basis"
    if state_choice != "custom":
        expected = "1" if state_choice in ("one", "minus", "minus_i") else "0"
        agreement = counts[expected] / sum(counts.values())
        verification = "All outcomes match" if agreement == 1 else "Some outcomes differ"

    # Reconstructed state coordinates
    bloch_out = calculate_bloch_coordinates(theta, phi, purity=1.0)
    
    return jsonify({
        "success": True,
        "input_state": {"label": label, "theta": theta, "phi": phi},
        "sample_classical_bits": {"c0": c0, "c1": c1},
        "pauli_applied": pauli_applied,
        "bob_measured_bit": bob_bit,
        "reconstructed_state": bloch_out,
        "measurement_basis": meas_basis,
        "measurement_counts": counts,
        "agreement_percentage": f"{agreement:.1%}" if agreement is not None else None,
        "verification_result": verification,
        "raw_counts": raw_counts
    })

@api_bp.route("/lab/measure", methods=["POST"])
def lab_measure():
    """Executes projective measurement in Z, X, or Y basis using Qiskit Aer."""
    data = request.get_json(silent=True) or {}
    basis = choice(data, "basis", BASES, upper=True)
    theta, phi = angles(data)
    shots = shot_count(data)
    
    from qiskit import QuantumCircuit
    from qiskit_aer import AerSimulator
    
    qc = QuantumCircuit(1, 1)
    if abs(theta) > 1e-6:
        qc.ry(theta, 0)
    if abs(phi) > 1e-6:
        qc.rz(phi, 0)
        
    rotate_to_measurement_basis(qc, qubit=0, basis=basis)
    qc.measure(0, 0)
    
    sim = AerSimulator()
    job = sim.run(qc, shots=shots)
    counts = job.result().get_counts()
    
    c0 = counts.get("0", 0)
    c1 = counts.get("1", 0)
    total = c0 + c1 or shots
    
    return jsonify({
        "success": True,
        "basis": basis,
        "counts": counts,
        "c0": c0,
        "c1": c1,
        "p0": round((c0 / total) * 100, 1),
        "p1": round((c1 / total) * 100, 1),
        "total_shots": total
    })
