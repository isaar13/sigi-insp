import os
import sqlite3
import tempfile
import unittest
from datetime import timedelta
from unittest.mock import patch

from app import TZ, create_app, now
from werkzeug.security import generate_password_hash


class TransportTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.tmp.name, 'test.sqlite3')
        self.app = create_app({'TESTING': True, 'DATABASE': self.path, 'SECRET_KEY': 'test-only'})
        with self.app.app_context():
            self.app.init_db()
        with self.db() as conn:
            conn.executemany('INSERT INTO users(id,name,email,password,role) VALUES (?,?,?,?,?)', [
                (1, 'Gestor', 'gestor@insp.cv', generate_password_hash('uma-senha-segura'), 'admin'),
                (2, 'Ana', 'ana@insp.cv', generate_password_hash('uma-senha-segura'), 'user'),
                (3, 'João', 'joao@insp.cv', generate_password_hash('uma-senha-segura'), 'user')])
        self.client = self.app.test_client()
        self.sign_in(2)

    def tearDown(self):
        self.tmp.cleanup()

    def db(self):
        return sqlite3.connect(self.path)

    def sign_in(self, uid):
        with self.client.session_transaction() as session:
            session.update(user_id=uid, csrf='test-token')

    def post(self, path, **data):
        return self.client.post(path, data={'csrf': 'test-token', **data})

    def booking(self, hours=48, duration=2, **changes):
        start = (now() + timedelta(hours=hours)).astimezone(TZ).replace(second=0, microsecond=0)
        data = dict(vehicle_id='1', passengers='2', destination='Santa Cruz', purpose='Missão de saúde pública',
                    start=start.strftime('%Y-%m-%dT%H:%M'), end=(start + timedelta(hours=duration)).strftime('%Y-%m-%dT%H:%M'))
        data.update(changes)
        return self.post('/reservas', **data)

    def count(self):
        with self.db() as conn:
            return conn.execute('SELECT COUNT(*) FROM bookings').fetchone()[0]

    def test_pages_and_access(self):
        self.assertEqual(self.client.get('/').status_code, 200)
        self.assertEqual(self.client.get('/administracao').status_code, 403)
        self.sign_in(1)
        self.assertEqual(self.client.get('/administracao').status_code, 200)
        self.client.post('/sair', data={'csrf': 'test-token'})
        self.assertEqual(self.client.get('/').status_code, 302)
        self.assertEqual(self.client.get('/entrar').status_code, 200)

    def test_24_hour_rule(self):
        self.booking(hours=23)
        self.assertEqual(self.count(), 0)
        self.booking(hours=25)
        self.assertEqual(self.count(), 1)

    def test_exact_boundary(self):
        fixed = now().replace(second=0, microsecond=0)
        with patch('app.now', return_value=fixed):
            self.booking(hours=24)
        self.assertEqual(self.count(), 1)

    def test_overlap_and_adjacent_bookings(self):
        self.booking()
        self.booking(hours=49)
        self.assertEqual(self.count(), 1)
        self.booking(hours=50)
        self.assertEqual(self.count(), 2)
        self.booking(vehicle_id='2')
        self.assertEqual(self.count(), 3)

    def test_validation(self):
        for changes in [dict(passengers='6'), dict(passengers='0'), dict(duration=-1), dict(destination=''), dict(vehicle_id='99')]:
            self.booking(**changes)
        self.assertEqual(self.count(), 0)

    def test_review_and_cancellation_permissions(self):
        self.booking()
        self.assertEqual(self.post('/reservas/1/approve').status_code, 403)
        self.sign_in(3)
        self.assertEqual(self.post('/reservas/1/cancel').status_code, 403)
        self.assertNotIn('Missão de saúde pública', self.client.get('/').get_data(as_text=True))
        self.sign_in(1)
        self.assertEqual(self.post('/reservas/1/approve').status_code, 302)
        with self.db() as conn:
            self.assertEqual(conn.execute('SELECT status FROM bookings').fetchone()[0], 'approved')
        self.booking(hours=49)
        self.assertEqual(self.count(), 1)
        self.sign_in(2)
        self.assertEqual(self.post('/reservas/1/cancel').status_code, 302)
        self.booking()
        self.assertEqual(self.count(), 2)

    def test_rejection_releases_slot(self):
        self.booking()
        self.sign_in(1)
        self.post('/reservas/1/reject')
        self.sign_in(2)
        self.booking()
        self.assertEqual(self.count(), 2)

    def test_csrf_and_login(self):
        self.assertEqual(self.client.post('/reservas').status_code, 400)
        self.post('/sair')
        self.client.get('/entrar')
        with self.client.session_transaction() as session:
            token = session['csrf']
        response = self.client.post('/entrar', data={'csrf': token, 'email': 'ana@insp.cv', 'password': 'uma-senha-segura'})
        self.assertEqual(response.status_code, 302)
        with self.client.session_transaction() as session:
            self.assertEqual(session['user_id'], 2)

    def test_admin_can_configure_and_create_user(self):
        self.sign_in(1)
        self.post('/administracao', kind='user', name='Maria', email='maria@insp.cv', password='outra-senha-segura', role='user')
        self.post('/administracao', kind='vehicle', id='1', name='Viatura de missão', plate='ST-00-AA', seats='4')
        with self.db() as conn:
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM users').fetchone()[0], 4)
            self.assertEqual(conn.execute('SELECT seats FROM vehicles WHERE id=1').fetchone()[0], 4)

    def test_react_state_privacy(self):
        self.booking()
        state = self.client.get('/api/state').get_json()
        self.assertEqual(len(state['bookings']), 1)
        self.assertNotIn('password', state['user'])
        self.assertEqual(state['users'], [])
        self.sign_in(3)
        state = self.client.get('/api/state').get_json()
        self.assertEqual(state['bookings'], [])
        self.assertNotIn('purpose', state['agenda'][0])
        self.assertNotIn('destination', state['agenda'][0])
        self.sign_in(1)
        state = self.client.get('/api/state').get_json()
        self.assertEqual(len(state['users']), 3)
        self.assertNotIn('password', state['users'][0])

    def test_react_mutations_and_errors(self):
        headers = {'Accept': 'application/json'}
        result = self.client.post('/reservas/999/approve', data={'csrf':'test-token'}, headers=headers)
        self.assertEqual(result.status_code, 404)
        self.assertFalse(result.get_json()['ok'])
        result = self.client.post('/reservas', data={'csrf':'test-token'}, headers=headers)
        self.assertEqual(result.status_code, 422)
        self.assertFalse(result.get_json()['ok'])
        self.booking()
        self.sign_in(1)
        result = self.client.post('/reservas/1/approve', data={'csrf':'test-token'}, headers=headers)
        self.assertTrue(result.get_json()['ok'])
        self.assertEqual(self.client.get('/api/state').get_json()['bookings'][0]['status'], 'approved')
        self.post('/sair')
        self.client.get('/api/state')
        with self.client.session_transaction() as session:
            token = session['csrf']
        result = self.client.post('/reservas', data={'csrf':token}, headers=headers)
        self.assertEqual(result.status_code, 401)
        self.assertIsNone(self.client.get('/api/state').get_json()['user'])

    def test_spa_routes(self):
        self.assertIn(b'/static/dist/app.js', self.client.get('/').data)
        self.assertEqual(self.client.get('/agenda').status_code, 200)


if __name__ == '__main__':
    unittest.main()
