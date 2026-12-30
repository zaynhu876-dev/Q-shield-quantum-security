"""Regression tests for workspace permissions, validation and displayed data."""
import unittest
from unittest.mock import patch

from app import create_app
from config import TestConfig
from database.database import db
from database.models import Experiment, SignatureNonce, User
from detection.threat_detector import evaluate_threat


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(TestConfig)
        self.context = self.app.app_context()
        self.context.push()
        self.client = self.app.test_client()

    def tearDown(self):
        db.session.remove()
        db.drop_all()
        self.context.pop()

    def demo(self):
        response = self.client.post("/api/demo", json={})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["user"]["role"], "demo")

    def test_workspace_requires_login(self):
        for path in ("dashboard", "statistics", "experiments", "experiments/1"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get("/api/" + path).status_code, 401)
        for path in ("experiments/run", "lab/state", "lab/measure", "lab/teleport", "lab/bell", "lab/pauli"):
            with self.subTest(path=path):
                self.assertEqual(self.client.post("/api/" + path, json={}).status_code, 401)
        self.assertEqual(self.client.get("/api/health").status_code, 200)
        self.assertEqual(self.client.get("/documentation").location, "/")

    def test_light_workspace_and_homepage_lab_entry(self):
        home = self.client.get("/login").data
        self.assertIn(b'data-demo="lab_view"', home)
        demo = self.client.post("/api/demo", json={"next": "lab_view"})
        self.assertIn(demo.json["redirect"], ("/lab", "/quantum-lab"))
        for html in [home, self.client.get("/lab").data, self.client.get("/experiment").data]:
            self.assertIn(b'data-theme="light"', html)
            self.assertNotIn(b"/documentation", html)
            self.assertNotIn(b"Pause", html)
            self.assertNotIn(b'id="motion"', html)

    def test_demo_opt_out_including_legacy_accounts(self):
        User.query.first().role = "lead_researcher"
        db.session.commit()
        self.demo()
        result = self.client.post("/api/experiments/run", json={"execution_backend": "IBM Quantum Hardware"})
        self.assertEqual(result.status_code, 403)
        self.app.config["ENABLE_DEMO"] = False
        self.assertEqual(self.client.get("/api/dashboard").status_code, 401)
        self.assertEqual(self.client.post("/api/demo", json={}).status_code, 403)
        self.assertNotIn(b"data-demo", self.client.get("/login").data)
        credentials = {"email": "admin@qshield.security", "password": "QShield@2026"}
        self.assertEqual(self.client.post("/api/login", json=credentials).status_code, 401)

    def test_json_and_request_size(self):
        self.assertEqual(self.client.post("/api/login", json=[]).status_code, 400)
        self.assertEqual(self.client.post("/api/demo", data={"next": "dashboard_view"}).status_code, 400)
        self.assertEqual(self.client.post("/api/demo", json={"next": "a" * 17000}).status_code, 413)

    def test_session_and_response_headers(self):
        self.demo()
        result = self.client.get("/dashboard")
        self.assertIn("script-src 'self'", result.headers["Content-Security-Policy"])
        self.assertEqual(result.headers["Cache-Control"], "no-store")
        self.assertEqual(result.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(self.client.get("/api/logout").status_code, 405)
        headers = {"Sec-Fetch-Site": "cross-site"}
        self.assertEqual(self.client.post("/api/logout", json={}, headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/me").status_code, 200)

    def test_invalid_experiment_never_saved(self):
        self.demo()
        for body in ([], {"attack_type": "Unknown"}, {"shots": 1.5}, {"shots": 5001},
                     {"shots": True}, {"noise_level": "NaN"}, {"noise_level": -1},
                     {"execution_backend": "Unknown"}, {"measurement_basis": None}):
            with self.subTest(body=body):
                self.assertEqual(self.client.post("/api/experiments/run", json=body).status_code, 400)
        self.assertEqual(Experiment.query.count(), 0)

    def test_lab_bounds(self):
        self.demo()
        for path, data in [("bell", {"bell_type": []}), ("pauli", {"operator": "unknown"}),
                           ("measure", {"shots": 5001}), ("measure", {"basis": "unknown"}),
                           ("state", {"theta": "inf"}), ("teleport", {"state_choice": "unknown"})]:
            with self.subTest(path=path):
                self.assertEqual(self.client.post("/api/lab/" + path, json=data).status_code, 400)

    def test_teleportation_uses_measured_agreement(self):
        self.demo()
        run = self.client.post("/api/lab/teleport", json={"state_choice": "minus_i"}).json
        self.assertEqual(run["measurement_basis"], "Y")
        self.assertEqual(run["measurement_counts"]["1"], 1000)
        self.assertEqual(run["agreement_percentage"], "100.0%")
        custom = self.client.post("/api/lab/teleport", json={"state_choice": "custom"}).json
        self.assertIsNone(custom["agreement_percentage"])

    def test_history_returns_selected_records(self):
        self.demo()
        self.assertIsNone(self.client.get("/api/dashboard").json["latest_experiment"])
        run = self.client.post("/api/experiments/run", json={"noise_level": 0, "shots": 100}).json
        self.assertEqual(run["experiment"]["qber"], 0)
        self.assertTrue(run["nonces"][0]["is_consumed"])
        filters = dict(threat_status="SECURE", attack_type="Legitimate Communication")
        self.assertEqual(self.client.get("/api/experiments", query_string=filters).json["total"], 1)
        filters["attack_type"] = "Replay Attack"
        self.assertEqual(self.client.get("/api/experiments", query_string=filters).json["total"], 0)

    def test_partial_record_rollback(self):
        self.demo()
        with patch.object(SignatureNonce, "consume", side_effect=RuntimeError("failed")):
            response = self.client.post("/api/experiments/run", json={"noise_level": 0})
        self.assertEqual(response.status_code, 500)
        self.assertEqual(Experiment.query.count(), 0)
        self.assertEqual(SignatureNonce.query.count(), 0)

    def test_label_and_measurement_are_distinct(self):
        status = evaluate_threat(0, 0, 0, "Intercept & Resend")
        self.assertEqual(status["threat_status"], "ATTACK DETECTED")
        self.assertIn("selected scenario", status["reason"])
        self.assertNotIn("exceeds", status["reason"])
