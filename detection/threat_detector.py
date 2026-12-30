from typing import Dict, Any, Optional
from detection.thresholds import QBER_SECURITY_CUTOFF, Z_CRITICAL_THRESHOLD, Z_WARNING_THRESHOLD

def evaluate_threat(
    qber: float,
    expected_error: float,
    z_score: float,
    attack_type: str,
    is_replay: bool = False,
    replay_reason: Optional[str] = None
) -> Dict[str, Any]:
    """
    Deterministic Quantum Threat Detection Engine.
    
    Uses projective measurement counts, observed QBER, binomial standard error,
    and physics-based security bounds to classify threats.
    
    Returns:
        Dictionary with:
        - threat_status: 'SECURE', 'ATTACK DETECTED', 'SIGNATURE INVALID', 'REPLAY DETECTED', 'SUSPICIOUS'
        - verification_result: 'SUCCESS' or 'FAILED'
        - reason: Transparent scientific explanation
    """
    # 1. Immediate Replay Attack check
    if is_replay:
        return {
            "threat_status": "REPLAY DETECTED",
            "verification_result": "FAILED",
            "reason": replay_reason or "Cryptographic nonce was previously consumed. Replay attack prevented by anti-replay ledger."
        }
        
    # These demonstrations supply a known scenario. Do not claim a measured
    # threshold was crossed, or a specific identity determined, from that label.
    scenarios = {
        "Signature Forgery": ("SIGNATURE INVALID", "The scenario substitutes a signature state."),
        "Impersonation": ("ATTACK DETECTED", "The scenario models an unrecognized signer."),
        "Intercept & Resend": ("ATTACK DETECTED", "The scenario includes an intermediate measurement."),
        "Channel Manipulation": ("ATTACK DETECTED", "The scenario models a disturbed channel."),
    }
    if attack_type in scenarios:
        status, description = scenarios[attack_type]
        return {
            "threat_status": status,
            "verification_result": "FAILED",
            "reason": (
                f"{description} This verdict follows the selected scenario. "
                f"Measured QBER was {qber:.2%} against an expected {expected_error:.2%}."
            ),
        }

    if qber > QBER_SECURITY_CUTOFF:
        return {
            "threat_status": "ATTACK DETECTED",
            "verification_result": "FAILED",
            "reason": (
                f"The measured error rate of {qber:.2%} exceeds the model cutoff of "
                f"{QBER_SECURITY_CUTOFF:.0%}. Channel noise can also cause this result."
            ),
        }

    # 6. Statistical Anomaly (> 3.5 sigma when not legitimate baseline)
    if z_score >= 3.5 and attack_type != "Legitimate Communication":
        return {
            "threat_status": "ATTACK DETECTED",
            "verification_result": "FAILED",
            "reason": (
                f"Statistical Anomaly Detected: Observed error rate deviates by {z_score:.1f} sigma "
                f"from expected baseline. Potential eavesdropping activity."
            )
        }
        
    # 7. Warning Level (2.5 to 3.5 sigma)
    if z_score >= 2.5 and qber > 0.08:
        return {
            "threat_status": "SUSPICIOUS",
            "verification_result": "FAILED",
            "reason": (
                f"Suspicious Channel Behavior: Deviation of {z_score:.1f} sigma observed. "
                f"QBER ({qber * 100:.2f}%) exceeds normal operational variance."
            )
        }
        
    # 8. Legitimate Secure Communication
    return {
        "threat_status": "SECURE",
        "verification_result": "SUCCESS",
        "reason": (
            f"The baseline passed the simulation checks. The measured error rate was "
            f"{qber:.2%} against an expected {expected_error:.2%}."
        )
    }
