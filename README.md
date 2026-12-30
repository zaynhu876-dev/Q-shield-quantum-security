# Q-SHIELD: Quantum-Inspired Cyber Threat Detection for Digital Signature Security

**Smart India Hackathon 2026**  
**Problem Statement ID:** SIH26141  
**Organization:** Egreen Quanta LLP  
**Category:** Software | **Theme:** Security  

---

## 1. Project Overview & Deliverables
**Q-SHIELD** is a teaching simulator for quantum digital signature concepts. Use **Launch demo** to open the shared workspace, run a baseline, and compare it with five labeled threat scenarios. The simulator uses Qiskit measurements, classical replay checks and scenario-specific rules. It cannot sign documents or identify an unknown attacker.

### Official SIH Deliverables:
1. **Prototype:** Fully functional web application with interactive quantum network visualization, rotatable Bloch sphere, live execution pipeline, and real-time Qiskit simulation.
2. **Code:** Modular Python 3.10+ and Flask codebase with Qiskit 2.5, SQLite persistence, and comprehensive test suite.

---

## 2. Core Architecture & Teleportation Protocol
Q-SHIELD models signature transmission using the Bennett et al. (1993) quantum teleportation protocol:

```
Alice (Signer)
      ↓
Quantum State |ψ⟩
      ↓
Bell-State Entanglement |Φ⁺⟩
      ↓
Quantum Teleportation (CNOT, H, Bell Measurement)
      ↓
Quantum Channel (Fiber) ───[ Eve Adversary Tap ]
      ↓
Bob (Verifier)
      ↓
Dynamic Pauli Corrections (X, Z)
      ↓
Projective Measurement across Conjugate Bases (Z, X, Y)
      ↓
Quantum Bit Error Rate (QBER) & Binomial Statistical Z-Score
      ↓
Deterministic Threat Detection Engine
      ↓
SQLite Cryptographic Audit Ledger & 3D Bloch Sphere
```

---

## 3. Threat Models & Detection Methodology

### Interpreting a result
The decision engine uses deterministic rules. The five threat demonstrations use their scenario labels or a replay check. The output does not measure the detection accuracy of a classifier. A baseline run above 11% QBER is flagged even if only noise is present. A baseline above 8% and at least 2.5 standard errors from the estimate is marked suspicious if it has not crossed 11%.

- **Quantum Bit Error Rate (QBER):** $QBER = \frac{N_{\text{error}}}{N_{\text{total}}}$
- **Expected Error Transfer Baseline:** $e_0 = 1.75 \times \text{noise\_rate}$
- **Binomial Standard Error:** $\sigma = \sqrt{\frac{e_0(1 - e_0)}{N}}$
- **Statistical Deviation:** $Z = \frac{|QBER - e_0|}{\sigma}$
- **Deterministic Boundary Rules:** 11.0% model QBER cutoff and anti-replay nonce tracking.

### Supported Attack Scenarios:
| Scenario | Adversary Mechanism | Observable Effect | System Verdict |
| :--- | :--- | :--- | :--- |
| **Legitimate Communication** | Alice teleports state over calibrated background noise. | $QBER \le 5\%$, nominal variance ($Z < 2\sigma$). | `SECURE` (SUCCESS) |
| **Intercept & Resend** | Eve projectively measures channel qubit $q_2$ in $X$-basis. | Irreversibly collapses Bell pair ($QBER \approx 50\%$). | `ATTACK DETECTED` (FAILED) |
| **Signature Forgery** | Attacker substitutes an altered/inverted quantum state. | Projective measurement flips ($QBER \approx 100\%$). | `SIGNATURE INVALID` (FAILED) |
| **Replay Attack** | Attacker intercepts and resends an earlier valid token. | SQLite nonce ledger detects token was consumed. | `REPLAY DETECTED` (FAILED) |
| **Impersonation** | Unregistered signer transmits without entangled key. | Scrambled probabilities ($QBER \approx 50\%$). | `ATTACK DETECTED` (FAILED) |
| **Channel Manipulation** | Adversary injects physical fiber disturbance/decoherence. | $QBER$ breaches the 11.0% cutoff threshold. | `ATTACK DETECTED` (FAILED) |

---

## 4. Technology Stack
- **Backend:** Python 3.10+, Flask 3.1, Flask-SQLAlchemy 3.1, Werkzeug password hashing
- **Database:** SQLite with SQLAlchemy ORM and transactional collision handling
- **Quantum Simulation:** Qiskit 2.5.2, Qiskit Aer 0.17.2 with dynamic circuits (`if_test`) and `NoiseModel`
- **Frontend:** HTML5, CSS3 (responsive dark and light themes), Vanilla JavaScript, Canvas, Three.js (optional 3D network)
- **Real Hardware (Optional):** Experimental IBM Quantum integration in `ibm/backend.py`. Requires a compatible runtime, configured device and a non-demo lead researcher account

---

## 5. Quick Start & Installation

### Prerequisites
- Python 3.10 or higher
- pip package manager

### 1. Clone & Enter Directory
```bash
git clone https://github.com/zainkhan435/Q-shield-quantum-security.git
cd Q-shield-quantum-security
```

### 2. Install Dependencies
```bash
pip install -r requirements.txt
```

### 3. Initialize & Run the Application
```bash
python app.py
```
The application will launch on **`http://127.0.0.1:5000`**.

### Demo Credentials:
- **Researcher Email:** `admin@qshield.security`
- **Password:** `QShield@2026`
The public demo opens with **Launch demo**. Its account is limited to simulation. The lab and experiment APIs require a session. Send JSON to the API, keep the session cookie, and use POST for logout.

### Before deployment
- This prototype has a shared ledger. All signed-in users can read the same experiments. Keep private data out of it.
- For a private installation, provision researcher accounts first and set `ENABLE_DEMO=false`. This also blocks existing demo sessions.
- Set `SECRET_KEY` to a persistent random secret shared by all server processes. Without it, sessions expire when the process restarts. Set `SESSION_COOKIE_SECURE=true` on HTTPS deployments. Never commit the populated `.env`.
- The default simulator needs no cloud credentials. Place public deployments behind request and compute limits. The application bounds shot counts and payload size per request.
- Fonts and Three.js r128 are served locally. Their license files are in `static/vendor`. Light mode is the default. Animations follow the system’s reduced motion setting. The network starts in diagram view. Select 3D on devices with WebGL to use the globe. Focus a 3D scene and use the arrow keys and +/− to rotate or zoom.

---

## 6. Verification & Automated Testing
To run the automated unit and end-to-end integration test suite:
```bash
python -m unittest discover -s tests
```
The suite checks authentication, Bell pairs, teleportation, all six scenarios, input validation, response headers, decision rules and SQLite rollback. The teleportation lab reports agreement in the chosen basis for presets. A custom state has no single-basis fidelity estimate.

The HTTP verification script writes sample runs. Use a disposable local database on port 5000 with the demo enabled.
```bash
python e2e_verification.py
```

---

## 7. Project Structure
```
q-shield/
├── app.py                      # Application factory & entrypoint
├── config.py                   # Configuration & security thresholds
├── requirements.txt            # Dependency manifest
├── README.md                   # Technical documentation
├── .env.example                # Safe environment variable template
├── .gitignore                  # Git ignore rules
├── e2e_verification.py         # HTTP test suite against live server
│
├── database/
│   ├── database.py             # SQLAlchemy instance
│   └── models.py               # User, Experiment, SignatureNonce, SecurityEvent
│
├── quantum/
│   ├── bell_state.py           # Entangled Bell pair generator
│   ├── teleportation.py        # Teleportation circuit with dynamic Pauli gates
│   ├── pauli.py                # Pauli correction matrix operators
│   ├── measurements.py         # Projective basis transforms (Z, X, Y)
│   ├── noise.py                # Aer depolarizing channel noise models
│   └── simulator.py            # AerSimulator runner & Bloch coordinates
│
├── attacks/
│   ├── intercept_resend.py     # Eve projective channel collapse
│   ├── forgery.py              # State inversion & tampering
│   ├── replay.py               # Cryptographic nonce replay evaluator
│   ├── impersonation.py        # Unregistered identity state injection
│   └── channel_manipulation.py # High decoherence channel injection
│
├── detection/
│   ├── qber.py                 # Quantum Bit Error Rate calculation
│   ├── statistics.py           # Binomial standard error & Z-score
│   ├── thresholds.py           # 11% cutoff & 3-sigma security bounds
│   └── threat_detector.py      # Deterministic decision engine
│
├── ibm/
│   └── backend.py              # Optional IBM Quantum hardware bridge
│
├── routes/
│   ├── auth.py                 # Session login, logout & demo user seed
│   ├── dashboard.py            # Protected HTML page views
│   └── api.py                  # REST API endpoints
│
├── templates/
│   ├── base.html               # Master layout with toasts & branding
│   ├── login.html              # Page 1: Public overview and sign in
│   ├── dashboard.html          # Page 2: Interactive topology & 3D Bloch sphere
│   ├── lab.html                # Interactive lab activities
│   ├── experiment.html         # Page 3: Lab workbench & counts chart
│   ├── history.html            # Page 4: SQLite experiment ledger & modal
│   └── components.html         # Reusable plots and result panels
│
├── static/
│   ├── css/
│   │   ├── overview.css        # Public overview
│   │   └── style.css           # Responsive application styles
│   └── js/
│       ├── main.js             # Toast notifications & logout
│       ├── orbit.js            # Interactive illustrations
│       ├── signal.js           # Protocol signal diagram
│       ├── scene.js            # Camera, motion and network view controls
│       ├── lab.js              # State, gates, pairs, measurements and noise
│       ├── dashboard.js        # Topology animation & metrics sync
│       ├── experiment.js       # Lab pipeline & Qiskit counts chart
│       ├── bloch.js            # Interactive Bloch sphere projection
│       └── history.js          # SQLite ledger filtering & modal
│
├── instance/
│   └── qshield.db              # SQLite persistent database
│
└── tests/
    ├── test_auth.py            # Authentication & session tests
    ├── test_quantum.py         # Circuit fidelity & Bloch math tests
    ├── test_attacks.py         # Attack scenarios tests
    ├── test_detection.py       # Deterministic rules tests
    ├── test_database.py        # Nonce uniqueness & integrity tests
    └── test_e2e_api.py         # End-to-end API tests for all 6 scenarios
```

---

## 8. Scientific Honesty & Limitations
This system is an authentic **quantum simulation and cybersecurity research prototype** designed to demonstrate quantum-measurement-based threat detection principles against digital signatures. It does not claim to replace formally proven production optical hardware or guarantee unconditional physical security against arbitrary side-channel attacks on physical detectors.
OFF-CAMPUS CODE = SX3P6N
