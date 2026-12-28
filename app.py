import functools
import os
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import click
from flask import Flask, abort, flash, g, get_flashed_messages, jsonify, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

TZ = ZoneInfo('Atlantic/Cape_Verde')


def now():
    return datetime.now(timezone.utc)


def create_app(test_config=None):
    app = Flask(__name__, instance_relative_config=True)
    Path(app.instance_path).mkdir(parents=True, exist_ok=True)
    secret_path = Path(app.instance_path) / 'secret.key'
    if not os.environ.get('SECRET_KEY') and not secret_path.exists():
        try:
            with open(secret_path, 'x', opener=lambda p, f: os.open(p, f, 0o600)) as f:
                f.write(secrets.token_hex(32))
        except FileExistsError:
            pass
    app.config.update(SECRET_KEY=os.environ.get('SECRET_KEY') or secret_path.read_text(),
                      DATABASE=os.environ.get('DATABASE_PATH', str(Path(app.instance_path) / 'transportes.sqlite3')),
                      SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE='Lax',
                      SESSION_COOKIE_SECURE=os.environ.get('COOKIE_SECURE') == '1',
                      MAX_CONTENT_LENGTH=64 * 1024, PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
                      TEMPLATES_AUTO_RELOAD=True)
    if test_config:
        app.config.update(test_config)

    def db():
        if 'db' not in g:
            g.db = sqlite3.connect(app.config['DATABASE'], timeout=15)
            g.db.row_factory = sqlite3.Row
            g.db.execute('PRAGMA foreign_keys=ON')
        return g.db

    @app.teardown_appcontext
    def close_db(error=None):
        if 'db' in g:
            g.db.close()

    def init_db():
        db().executescript('''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
                password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','user')));
            CREATE TABLE IF NOT EXISTS vehicles (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, plate TEXT NOT NULL,
                seats INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
            CREATE TABLE IF NOT EXISTS bookings (
                id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
                vehicle_id INTEGER NOT NULL REFERENCES vehicles(id), destination TEXT NOT NULL,
                purpose TEXT NOT NULL, passengers INTEGER NOT NULL,
                start TEXT NOT NULL, end TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
                created_at TEXT NOT NULL, reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT);
            CREATE INDEX IF NOT EXISTS booking_dates ON bookings(vehicle_id, status, start, end);
            CREATE TABLE IF NOT EXISTS login_attempts (email TEXT NOT NULL, attempted_at TEXT NOT NULL);
        ''')
        if db().execute('SELECT COUNT(*) FROM vehicles').fetchone()[0] == 0:
            db().executemany('INSERT INTO vehicles(name,plate,seats) VALUES (?,?,?)',
                             [(f'Veículo {i}', 'Por configurar', 5) for i in range(1, 4)])
        db().commit()

    def protected(admin=False):
        def decorator(view):
            @functools.wraps(view)
            def wrapped(*args, **kwargs):
                if not g.user:
                    if request.headers.get('Accept') == 'application/json':
                        abort(401)
                    return redirect(url_for('login'))
                if admin and g.user['role'] != 'admin':
                    abort(403)
                return view(*args, **kwargs)
            return wrapped
        return decorator

    @app.before_request
    def security():
        g.user = db().execute('SELECT * FROM users WHERE id=?', (session.get('user_id'),)).fetchone()
        if 'csrf' not in session:
            session['csrf'] = secrets.token_hex(32)
        if request.method == 'POST' and not secrets.compare_digest(session['csrf'], request.form.get('csrf', '')):
            abort(400, 'Sessão expirada. Atualize a página e tente novamente.')

    @app.after_request
    def headers(response):
        if request.method == 'POST' and request.headers.get('Accept') == 'application/json' and response.status_code in (301, 302, 303):
            messages = get_flashed_messages(with_categories=True)
            failed = any(category == 'error' for category, _ in messages)
            response = jsonify(ok=not failed, messages=[{'type': category, 'text': message} for category, message in messages])
            response.status_code = 422 if failed else 200
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['Referrer-Policy'] = 'same-origin'
        response.headers['Content-Security-Policy'] = "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'self'"
        response.headers['Cache-Control'] = 'no-store'
        return response

    @app.errorhandler(400)
    @app.errorhandler(401)
    @app.errorhandler(403)
    @app.errorhandler(404)
    @app.errorhandler(409)
    @app.errorhandler(413)
    def request_error(error):
        if request.headers.get('Accept') == 'application/json':
            descriptions = {400: 'Sessão expirada. Atualize a página.', 401: 'A sessão terminou. Entre novamente.', 403: 'Não tem permissão para esta ação.',
                            404: 'O registo já não existe.', 409: 'A reserva já foi alterada ou a viagem já começou.',
                            413: 'Os dados enviados excedem o tamanho permitido.'}
            return jsonify(ok=False, messages=[{'type': 'error', 'text': descriptions[error.code]}]), error.code
        return error

    @app.get('/api/state')
    def state():
        if not g.user:
            return jsonify(user=None, csrf=session['csrf'])
        scope = '' if g.user['role'] == 'admin' else ' WHERE b.user_id=?'
        args = () if not scope else (g.user['id'],)
        bookings = db().execute('SELECT b.*, v.name vehicle, u.name requester FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id JOIN users u ON u.id=b.user_id' + scope + ' ORDER BY b.start DESC', args).fetchall()
        busy = [r['vehicle_id'] for r in db().execute("SELECT vehicle_id FROM bookings WHERE status='approved' AND start<=? AND end>?", (now().isoformat(), now().isoformat()))]
        agenda = db().execute("SELECT b.id,b.start,b.end,b.status,v.name vehicle FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id WHERE b.status IN ('pending','approved') AND b.end>? ORDER BY b.start LIMIT 50", (now().isoformat(),)).fetchall()
        users = db().execute('SELECT id,name,email,role FROM users ORDER BY name').fetchall() if g.user['role'] == 'admin' else []
        return jsonify(user={key: g.user[key] for key in ('id', 'name', 'email', 'role')}, csrf=session['csrf'],
                       vehicles=[dict(r) for r in db().execute('SELECT * FROM vehicles ORDER BY id')],
                       bookings=[dict(r) for r in bookings], busy=busy, agenda=[dict(r) for r in agenda],
                       users=[dict(r) for r in users], now=now().isoformat(),
                       minimum=(now() + timedelta(hours=24, minutes=1)).astimezone(TZ).strftime('%Y-%m-%dT%H:%M'))

    @app.template_filter('date')
    def format_date(value):
        return datetime.fromisoformat(value).astimezone(TZ).strftime('%d/%m/%Y · %H:%M')

    @app.context_processor
    def context():
        return dict(statuses={'pending': 'Pendente', 'approved': 'Aprovada', 'rejected': 'Recusada', 'cancelled': 'Cancelada'},
                    today=now().astimezone(TZ).strftime('%d/%m/%Y'), now_iso=now().isoformat())

    @app.route('/entrar', methods=['GET', 'POST'])
    def login():
        if request.method == 'POST':
            email = request.form.get('email', '').strip().lower()
            cutoff = (now() - timedelta(minutes=15)).isoformat()
            db().execute('DELETE FROM login_attempts WHERE attempted_at < ?', (cutoff,))
            attempts = db().execute('SELECT COUNT(*) FROM login_attempts WHERE email=?', (email,)).fetchone()[0]
            user = db().execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
            if attempts >= 10:
                flash('Demasiadas tentativas. Tente novamente dentro de 15 minutos.', 'error')
            elif user and check_password_hash(user['password'], request.form.get('password', '')):
                db().execute('DELETE FROM login_attempts WHERE email=?', (email,))
                db().commit()
                session.clear()
                session.update(user_id=user['id'], csrf=secrets.token_hex(32))
                session.permanent = True
                return redirect(url_for('dashboard'))
            else:
                db().execute('INSERT INTO login_attempts VALUES (?,?)', (email, now().isoformat()))
                flash('E-mail ou palavra-passe incorretos.', 'error')
            db().commit()
        return render_template('spa.html')

    @app.post('/sair')
    def logout():
        session.clear()
        return redirect(url_for('login'))

    @app.get('/agenda')
    @protected()
    def agenda_page():
        return render_template('spa.html')

    @app.get('/')
    @protected()
    def dashboard():
        return render_template('spa.html')

    @app.post('/reservas')
    @protected()
    def book():
        try:
            start = datetime.fromisoformat(request.form['start']).replace(tzinfo=TZ).astimezone(timezone.utc)
            end = datetime.fromisoformat(request.form['end']).replace(tzinfo=TZ).astimezone(timezone.utc)
            vehicle_id, passengers = int(request.form['vehicle_id']), int(request.form['passengers'])
            destination, purpose = request.form['destination'].strip(), request.form['purpose'].strip()
            if start < now() + timedelta(hours=24):
                raise ValueError('A reserva deve ser feita com pelo menos 24 horas de antecedência.')
            if end <= start:
                raise ValueError('O regresso deve ser posterior à partida.')
            if not destination or not purpose or len(destination) > 160 or len(purpose) > 1000:
                raise ValueError('Preencha o destino (até 160 caracteres) e o motivo (até 1000).')
            db().execute('BEGIN IMMEDIATE')
            vehicle = db().execute('SELECT * FROM vehicles WHERE id=? AND active=1', (vehicle_id,)).fetchone()
            if not vehicle or not 1 <= passengers <= vehicle['seats']:
                raise ValueError('Escolha um veículo disponível e respeite a sua lotação.')
            conflict = db().execute("SELECT id FROM bookings WHERE vehicle_id=? AND status IN ('pending','approved') AND start<? AND end>?", (vehicle_id, end.isoformat(), start.isoformat())).fetchone()
            if conflict:
                raise ValueError('Este veículo já tem uma reserva nesse período. Escolha outro horário ou veículo.')
            db().execute('INSERT INTO bookings(user_id,vehicle_id,destination,purpose,passengers,start,end,created_at) VALUES (?,?,?,?,?,?,?,?)',
                         (g.user['id'], vehicle_id, destination, purpose, passengers, start.isoformat(), end.isoformat(), now().isoformat()))
            db().commit()
            flash('Pedido de reserva enviado para aprovação.', 'success')
        except (ValueError, KeyError) as exc:
            db().rollback()
            flash(str(exc) if isinstance(exc, ValueError) else 'Preencha todos os campos da reserva.', 'error')
        return redirect(url_for('dashboard'))

    @app.post('/reservas/<int:booking_id>/<action>')
    @protected()
    def review(booking_id, action):
        db().execute('BEGIN IMMEDIATE')
        booking = db().execute('SELECT * FROM bookings WHERE id=?', (booking_id,)).fetchone()
        if not booking:
            abort(404)
        if action == 'cancel' and (g.user['role'] == 'admin' or booking['user_id'] == g.user['id']):
            if booking['status'] not in ('pending', 'approved') or booking['start'] <= now().isoformat():
                abort(409)
            status = 'cancelled'
        elif action in ('approve', 'reject') and g.user['role'] == 'admin':
            if booking['status'] != 'pending' or booking['start'] <= now().isoformat():
                abort(409)
            status = 'approved' if action == 'approve' else 'rejected'
        else:
            abort(403)
        db().execute('UPDATE bookings SET status=?, reviewed_by=?, reviewed_at=? WHERE id=?', (status, g.user['id'], now().isoformat(), booking_id))
        db().commit()
        flash('Reserva atualizada.', 'success')
        return redirect(url_for('dashboard'))

    @app.route('/administracao', methods=['GET', 'POST'])
    @protected(admin=True)
    def admin():
        if request.method == 'POST':
            try:
                if request.form.get('kind') == 'user':
                    name, email, password = request.form['name'].strip(), request.form['email'].strip().lower(), request.form['password']
                    role = request.form.get('role', 'user')
                    if not name or len(name) > 100 or '@' not in email or len(email) > 254 or len(password) < 12 or role not in ('admin', 'user'):
                        raise ValueError('Verifique os dados. A palavra-passe precisa de pelo menos 12 caracteres.')
                    db().execute('INSERT INTO users(name,email,password,role) VALUES (?,?,?,?)', (name,email,generate_password_hash(password),role))
                else:
                    seats = int(request.form['seats'])
                    name, plate = request.form['name'].strip(), request.form['plate'].strip()
                    if not name or not plate or len(name) > 100 or len(plate) > 30 or not 1 <= seats <= 50:
                        raise ValueError('Verifique o nome, a matrícula e a lotação do veículo.')
                    db().execute('UPDATE vehicles SET name=?,plate=?,seats=? WHERE id=?', (name,plate,seats,int(request.form['id'])))
                db().commit()
                flash('Dados guardados.', 'success')
            except (ValueError, KeyError, sqlite3.IntegrityError) as exc:
                db().rollback()
                flash(str(exc) if isinstance(exc, ValueError) else 'Não foi possível guardar. Verifique os dados e se o e-mail já existe.', 'error')
            return redirect(url_for('admin'))
        return render_template('spa.html')

    @app.cli.command('init-db')
    def init_command():
        init_db()
        click.echo('Base de dados inicializada com três veículos.')

    @app.cli.command('create-admin')
    @click.option('--name', prompt='Nome')
    @click.option('--email', prompt='E-mail')
    @click.option('--password', prompt='Palavra-passe', hide_input=True, confirmation_prompt=True)
    def create_admin(name, email, password):
        if len(password) < 12:
            raise click.ClickException('Use pelo menos 12 caracteres.')
        init_db()
        try:
            db().execute('INSERT INTO users(name,email,password,role) VALUES (?,?,?,?)', (name,email.lower().strip(),generate_password_hash(password),'admin'))
            db().commit()
        except sqlite3.IntegrityError:
            raise click.ClickException('Este e-mail já existe.')
        click.echo('Gestor criado.')

    app.init_db = init_db
    return app


app = create_app()
