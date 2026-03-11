from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename
import sqlite3
import jwt
import datetime
from functools import wraps
import os

app = Flask(__name__, static_folder='.')
CORS(app)

app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0
app.config['TEMPLATES_AUTO_RELOAD'] = True
app.config['SECRET_KEY'] = 'your-secret-key-change-this-in-production'
app.config['DATABASE'] = 'client_management.db'
app.config['UPLOAD_FOLDER'] = 'uploads'
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024

if not os.path.exists('uploads'):
    os.makedirs('uploads')

def get_db():
    db = sqlite3.connect(app.config['DATABASE'])
    db.row_factory = sqlite3.Row
    return db

def init_db():
    if not os.path.exists(app.config['DATABASE']):
        db = get_db()
        with open('schema.sql', 'r') as f:
            db.executescript(f.read())
        db.commit()
        db.close()
        print("Database initialized!")

def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = request.headers.get('Authorization')
        if not token:
            return jsonify({'message': 'Token missing'}), 401
        try:
            if token.startswith('Bearer '):
                token = token[7:]
            data = jwt.decode(token, app.config['SECRET_KEY'], algorithms=['HS256'])
            current_user = data
        except:
            return jsonify({'message': 'Token invalid'}), 401
        return f(current_user, *args, **kwargs)
    return decorated

@app.route('/api/login', methods=['POST'])
def login():
    data = request.get_json()
    user_id = data.get('userId')
    password = data.get('password')
    
    db = get_db()
    user = db.execute('SELECT * FROM users WHERE user_id = ? AND password = ?', (user_id, password)).fetchone()
    
    if user:
        db.execute('INSERT INTO session_logs (user_id, role, action) VALUES (?, ?, ?)',
                   (user['user_id'], user['role'], 'login'))
        db.commit()
        
        token = jwt.encode({
            'userId': user['user_id'],
            'role': user['role'],
            'name': user['name'],
            'email': user['email'],
            'exp': datetime.datetime.utcnow() + datetime.timedelta(hours=24)
        }, app.config['SECRET_KEY'], algorithm='HS256')
        
        db.close()
        
        return jsonify({
            'success': True,
            'token': token,
            'user': {
                'userId': user['user_id'],
                'role': user['role'],
                'name': user['name'],
                'email': user['email']
            }
        })
    
    db.close()
    return jsonify({'success': False, 'message': 'Invalid credentials'}), 401

@app.route('/api/logout', methods=['POST'])
@token_required
def logout(current_user):
    db = get_db()
    db.execute('INSERT INTO session_logs (user_id, role, action) VALUES (?, ?, ?)',
               (current_user['userId'], current_user['role'], 'logout'))
    db.commit()
    db.close()
    return jsonify({'success': True})

@app.route('/api/clients', methods=['GET'])
@token_required
def get_clients(current_user):
    db = get_db()
    clients = db.execute('SELECT * FROM clients ORDER BY created_at DESC').fetchall()
    db.close()
    return jsonify([dict(client) for client in clients])

@app.route('/api/clients', methods=['POST'])
@token_required
def add_client(current_user):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    data = request.get_json()
    db = get_db()
    
    cursor = db.execute('''
        INSERT INTO clients (client_name, vendor, location, quick_notes, evidence_folder, reports_folder, expiry_date)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    ''', (data.get('clientName'), data.get('vendor'), data.get('location'),
          data.get('quickNotes'), data.get('evidenceFolder'), data.get('reportsFolder'), data.get('expiryDate')))
    
    client_id = cursor.lastrowid
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (client_id, current_user['userId'], current_user['name'], 'Created client'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True, 'id': client_id})

@app.route('/api/clients/<int:client_id>', methods=['GET'])
@token_required
def get_client(current_user, client_id):
    db = get_db()
    client = db.execute('SELECT * FROM clients WHERE id = ?', (client_id,)).fetchone()
    
    if not client:
        db.close()
        return jsonify({'message': 'Client not found'}), 404
    
    pocs = db.execute('SELECT * FROM poc WHERE client_id = ?', (client_id,)).fetchall()
    controls = db.execute('SELECT * FROM client_controls WHERE client_id = ? ORDER BY display_order, id', (client_id,)).fetchall()
    special_controls = db.execute('SELECT * FROM special_controls WHERE client_id = ? ORDER BY control_type', (client_id,)).fetchall()
    history = db.execute('SELECT * FROM edit_history WHERE client_id = ? ORDER BY timestamp DESC', (client_id,)).fetchall()
    
    db.close()
    
    client_data = dict(client)
    client_data['poc'] = [dict(poc) for poc in pocs]
    client_data['controls'] = [dict(control) for control in controls]
    client_data['specialControls'] = [dict(sc) for sc in special_controls]
    client_data['editHistory'] = [dict(h) for h in history]
    
    return jsonify(client_data)

@app.route('/api/clients/<int:client_id>', methods=['PUT'])
@token_required
def update_client(current_user, client_id):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    data = request.get_json()
    db = get_db()
    
    # Block edits on a closed/submitted project
    client = db.execute('SELECT is_finished, can_resubmit FROM clients WHERE id = ?', (client_id,)).fetchone()
    if client and client['is_finished'] and not client['can_resubmit']:
        db.close()
        return jsonify({'message': 'Project is closed. No changes allowed.'}), 403
    
    db.execute('''
        UPDATE clients SET
            client_name = ?, vendor = ?, location = ?, quick_notes = ?,
            evidence_folder = ?, reports_folder = ?, expiry_date = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    ''', (data.get('clientName'), data.get('vendor'), data.get('location'),
          data.get('quickNotes'), data.get('evidenceFolder'),
          data.get('reportsFolder'), data.get('expiryDate'), client_id))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (client_id, current_user['userId'], current_user['name'], 'Updated client'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/clients/<int:client_id>', methods=['DELETE'])
@token_required
def delete_client(current_user, client_id):
    if current_user['role'] != 'admin':
        return jsonify({'message': 'Only admin can delete'}), 403
    
    db = get_db()
    db.execute('DELETE FROM clients WHERE id = ?', (client_id,))
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/clients/<int:client_id>/start', methods=['POST'])
@token_required
def start_project(current_user, client_id):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    db = get_db()
    
    client = db.execute('SELECT is_started FROM clients WHERE id = ?', (client_id,)).fetchone()
    if client and client['is_started']:
        db.close()
        return jsonify({'message': 'Already started'}), 400
    
    db.execute('''
        UPDATE clients SET
            is_started = 1, work_status = 'Open', current_status = 'In Progress',
            work_start_date = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    ''', (client_id,))
    
    standard_controls = db.execute('SELECT * FROM standard_controls ORDER BY display_order').fetchall()
    
    for idx, control in enumerate(standard_controls):
        db.execute('''
            INSERT INTO client_controls (client_id, control_no, control_name, status, is_additional, display_order)
            VALUES (?, ?, ?, 'Not Started', 0, ?)
        ''', (client_id, control['control_no'], control['control_name'], idx))
    
    db.execute("INSERT INTO special_controls (client_id, control_type, status) VALUES (?, 'Audit Meeting', 'Pending')", (client_id,))
    db.execute("INSERT INTO special_controls (client_id, control_type, status) VALUES (?, 'Document Submission', 'Not Started')", (client_id,))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (client_id, current_user['userId'], current_user['name'], 'Started project'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/clients/<int:client_id>/submit', methods=['POST'])
@token_required
def submit_project(current_user, client_id):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    db = get_db()
    
    incomplete = db.execute('SELECT COUNT(*) as count FROM client_controls WHERE client_id = ? AND status != "Completed" AND is_additional = 0', (client_id,)).fetchone()
    
    if incomplete['count'] > 0:
        db.close()
        return jsonify({'success': False, 'message': f'{incomplete["count"]} standard controls not completed'}), 400
    
    # Also require all additional purchases to be Completed
    incomplete_purchases = db.execute('SELECT COUNT(*) as count FROM client_controls WHERE client_id = ? AND status != "Completed" AND is_additional = 1', (client_id,)).fetchone()
    
    if incomplete_purchases['count'] > 0:
        db.close()
        return jsonify({'success': False, 'message': f'{incomplete_purchases["count"]} additional purchase(s) not completed'}), 400
    
    incomplete_special = db.execute('''
        SELECT COUNT(*) as count FROM special_controls
        WHERE client_id = ? AND
            ((control_type = 'Audit Meeting' AND status NOT IN ('Done', 'Re-Scheduled'))
            OR (control_type = 'Document Submission' AND status != 'Completed'))
    ''', (client_id,)).fetchone()
    
    if incomplete_special['count'] > 0:
        db.close()
        return jsonify({'success': False, 'message': 'Audit Meeting and Document Submission must be completed'}), 400
    
    db.execute('''
        UPDATE clients SET
            is_submitted = 1, is_finished = 1, can_resubmit = 0,
            work_status = 'Closed', current_status = 'Completed',
            submission_date = CURRENT_TIMESTAMP, progress = 100,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    ''', (client_id,))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (client_id, current_user['userId'], current_user['name'], 'Submitted project'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/clients/<int:client_id>/reopen', methods=['POST'])
@token_required
def reopen_project(current_user, client_id):
    if current_user['role'] != 'admin':
        return jsonify({'message': 'Only admin can reopen'}), 403
    
    db = get_db()
    
    db.execute('''
        UPDATE clients SET
            is_finished = 0, can_resubmit = 1, work_status = 'Reopened',
            current_status = 'Resubmitted', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    ''', (client_id,))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (client_id, current_user['userId'], current_user['name'], 'Reopened project'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/controls/<int:control_id>', methods=['PUT'])
@token_required
def update_control(current_user, control_id):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    data = request.get_json()
    db = get_db()
    
    control = db.execute('SELECT * FROM client_controls WHERE id = ?', (control_id,)).fetchone()
    
    if control['is_locked']:
        db.close()
        return jsonify({'message': 'Control is locked'}), 400
    
    assigned_to = control['assigned_to'] or current_user['name']
    date = control['date'] or datetime.date.today().isoformat()
    
    # Only update remarks if explicitly provided; preserve existing remarks otherwise
    new_remarks = data.get('remarks') if 'remarks' in data else control['remarks']
    new_status = data.get('status') if 'status' in data else control['status']
    is_locked = 1 if new_status == 'Completed' else 0
    
    db.execute('''
        UPDATE client_controls SET
            assigned_to = ?, status = ?, date = ?, remarks = ?, is_locked = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    ''', (assigned_to, new_status, date, new_remarks, is_locked, control_id))
    
    # Recalculate progress after status change
    total = db.execute('SELECT COUNT(*) as count FROM client_controls WHERE client_id = ? AND is_additional = 0', (control['client_id'],)).fetchone()['count']
    completed = db.execute('SELECT COUNT(*) as count FROM client_controls WHERE client_id = ? AND is_additional = 0 AND status = "Completed"', (control['client_id'],)).fetchone()['count']
    progress = int((completed / total) * 100) if total > 0 else 0
    db.execute('UPDATE clients SET progress = ? WHERE id = ?', (progress, control['client_id']))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (control['client_id'], current_user['userId'], current_user['name'],
          f'Updated {control["control_no"]} to {new_status}'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/clients/<int:client_id>/controls', methods=['POST'])
@token_required
def add_control(current_user, client_id):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    data = request.get_json()
    db = get_db()
    
    db.execute('''
        INSERT INTO client_controls (
            client_id, control_no, control_name, assigned_to, status, is_additional,
            buying_price, selling_price, invoice_file, submitted_date, remarks
        ) VALUES (?, ?, ?, ?, 'Not Started', 1, ?, ?, ?, CURRENT_DATE, ?)
    ''', (client_id, data.get('controlNo'), data.get('controlName'),
          data.get('serviceType'),
          data.get('buyingPrice'), data.get('sellingPrice'),
          data.get('invoiceFile'), data.get('remarks')))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (client_id, current_user['userId'], current_user['name'],
          f'Added purchase "{data.get("controlName")}"'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/controls/<int:control_id>', methods=['DELETE'])
@token_required
def delete_control(current_user, control_id):
    if current_user['role'] != 'admin':
        return jsonify({'message': 'Only admin can delete'}), 403
    
    db = get_db()
    control = db.execute('SELECT * FROM client_controls WHERE id = ?', (control_id,)).fetchone()
    
    if not control or not control['is_additional']:
        db.close()
        return jsonify({'message': 'Can only delete purchases'}), 400
    
    db.execute('DELETE FROM client_controls WHERE id = ?', (control_id,))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (control['client_id'], current_user['userId'], current_user['name'],
          f'Deleted purchase "{control["control_name"]}"'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/special-controls/<int:special_control_id>', methods=['PUT'])
@token_required
def update_special_control(current_user, special_control_id):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    data = request.get_json()
    db = get_db()
    
    special_control = db.execute('SELECT * FROM special_controls WHERE id = ?', (special_control_id,)).fetchone()
    
    if not special_control:
        db.close()
        return jsonify({'message': 'Not found'}), 404
    
    # Only update remarks if explicitly provided; preserve existing remarks otherwise
    new_remarks = data.get('remarks') if 'remarks' in data else special_control['remarks']
    new_status = data.get('status') if 'status' in data else special_control['status']
    
    db.execute('''
        UPDATE special_controls SET
            status = ?, remarks = ?, updated_by = ?,
            updated_date = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    ''', (new_status, new_remarks, current_user['userId'], special_control_id))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (special_control['client_id'], current_user['userId'], current_user['name'],
          f'Updated {special_control["control_type"]} to {data.get("status")}'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/upload-invoice', methods=['POST'])
@token_required
def upload_invoice(current_user):
    if 'file' not in request.files:
        return jsonify({'success': False, 'message': 'No file provided'}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'success': False, 'message': 'No file selected'}), 400
    
    # Use secure_filename but fall back to original name if it gets blanked
    original_name = file.filename
    safe_name = secure_filename(original_name)
    if not safe_name:
        # Replace spaces/special chars simply
        safe_name = ''.join(c if c.isalnum() or c in '._-' else '_' for c in original_name)
    
    timestamp = datetime.datetime.now().strftime('%Y%m%d_%H%M%S_')
    filename = timestamp + safe_name
    filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
    file.save(filepath)
    
    return jsonify({'success': True, 'filename': filename})

@app.route('/api/clients/<int:client_id>/poc', methods=['POST'])
@token_required
def add_poc(current_user, client_id):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    data = request.get_json()
    db = get_db()
    
    # Block on closed project
    client_row = db.execute('SELECT is_finished, can_resubmit FROM clients WHERE id = ?', (client_id,)).fetchone()
    if client_row and client_row['is_finished'] and not client_row['can_resubmit']:
        db.close()
        return jsonify({'message': 'Project is closed. No changes allowed.'}), 403
    
    db.execute('''
        INSERT INTO poc (client_id, name, number, email, designation)
        VALUES (?, ?, ?, ?, ?)
    ''', (client_id, data.get('name'), data.get('number'),
          data.get('email'), data.get('designation')))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (client_id, current_user['userId'], current_user['name'],
          f'Added POC "{data.get("name")}"'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/poc/<int:poc_id>', methods=['PUT'])
@token_required
def update_poc(current_user, poc_id):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    data = request.get_json()
    db = get_db()
    
    poc = db.execute('SELECT client_id FROM poc WHERE id = ?', (poc_id,)).fetchone()
    
    # Block on closed project
    client_row = db.execute('SELECT is_finished, can_resubmit FROM clients WHERE id = ?', (poc['client_id'],)).fetchone()
    if client_row and client_row['is_finished'] and not client_row['can_resubmit']:
        db.close()
        return jsonify({'message': 'Project is closed. No changes allowed.'}), 403
    
    db.execute('''
        UPDATE poc SET name = ?, number = ?, email = ?, designation = ?
        WHERE id = ?
    ''', (data.get('name'), data.get('number'), data.get('email'),
          data.get('designation'), poc_id))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (poc['client_id'], current_user['userId'], current_user['name'],
          f'Updated POC "{data.get("name")}"'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/poc/<int:poc_id>', methods=['DELETE'])
@token_required
def delete_poc(current_user, poc_id):
    if current_user['role'] != 'admin':
        return jsonify({'message': 'Only admin can delete'}), 403
    
    db = get_db()
    poc = db.execute('SELECT * FROM poc WHERE id = ?', (poc_id,)).fetchone()
    
    db.execute('DELETE FROM poc WHERE id = ?', (poc_id,))
    
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (poc['client_id'], current_user['userId'], current_user['name'],
          f'Deleted POC "{poc["name"]}"'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/clients/<int:client_id>/checklist', methods=['GET'])
@token_required
def get_checklist(current_user, client_id):
    db = get_db()
    
    existing = db.execute('SELECT COUNT(*) as count FROM checklist_items WHERE client_id = ?', (client_id,)).fetchone()
    
    if existing['count'] == 0:
        create_default_checklist(db, client_id)
    
    # Fetch vendor name to substitute into dynamic checklist items
    client_row = db.execute('SELECT vendor FROM clients WHERE id = ?', (client_id,)).fetchone()
    vendor = (client_row['vendor'] if client_row and client_row['vendor'] else 'Client') 
    
    items = db.execute('SELECT * FROM checklist_items WHERE client_id = ? ORDER BY display_order, id', (client_id,)).fetchall()
    db.close()
    
    # Replace {vendor} placeholder AND legacy 'Aramco' text dynamically with actual vendor name
    result = []
    for item in items:
        d = dict(item)
        name = d.get('item_name') or ''
        if '{vendor}' in name:
            d['item_name'] = name.replace('{vendor}', vendor)
        elif 'submitted to Aramco' in name:
            d['item_name'] = name.replace('Aramco', vendor)
        result.append(d)
    
    return jsonify(result)

@app.route('/api/checklist/<int:item_id>', methods=['PUT'])
@token_required
def update_checklist_item(current_user, item_id):
    if current_user['role'] not in ['admin', 'worker']:
        return jsonify({'message': 'Permission denied'}), 403
    
    data = request.get_json()
    db = get_db()
    
    item = db.execute('SELECT client_id FROM checklist_items WHERE id = ?', (item_id,)).fetchone()
    
    db.execute('''
        UPDATE checklist_items SET  
            is_checked = ?, checked_by = ?, checked_date = CURRENT_TIMESTAMP,
            notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    ''', (data.get('isChecked', 0), current_user['userId'] if data.get('isChecked') else None,
          data.get('notes'), item_id))
    
    action = 'Checked' if data.get('isChecked') else 'Unchecked'
    db.execute('''
        INSERT INTO edit_history (client_id, user_id, user_name, action)
        VALUES (?, ?, ?, ?)
    ''', (item['client_id'], current_user['userId'], current_user['name'],
          f'{action} checklist item'))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

# ccc Check list

def create_default_checklist(db, client_id):
    checklist_template = [
        ('1. Project Initiation', None, 'Meeting scheduled, objectives communicated', 1),
        ('2. System & Infrastructure Information Collection', None, 'Server, user management, endpoints documented', 2),
        ('3. Communication & Email Controls', None, 'Email platform, security controls verified', 3),
        ('4. Security Controls Assessment', None, 'Endpoint security, authentication reviewed', 4),
        ('5. Policy & Documentation Preparation', None, '8 mandatory CCC documents completed', 5),
        ('6. Evidence Collection', None, 'Screenshots, reports, logs gathered', 6),
        ('7. Pre-Audit Internal Review', None, 'Review completed, gaps identified', 7),
        ('8. Audit Finalization', None, 'Report prepared, submitted to {vendor}', 8),
    ]
    
    for section, subsection, item_name, order in checklist_template:
        db.execute('''
            INSERT INTO checklist_items (client_id, section, subsection, item_name, display_order)
            VALUES (?, ?, ?, ?, ?)
        ''', (client_id, section, subsection, item_name, order))
    
    db.commit()

@app.route('/api/users', methods=['GET'])
@token_required
def get_users(current_user):
    # All authenticated users can view the user list
    
    db = get_db()
    users = db.execute('SELECT * FROM users ORDER BY created_at DESC').fetchall()
    db.close()
    
    return jsonify([dict(user) for user in users])

@app.route('/api/users', methods=['POST'])
@token_required
def create_user(current_user):
    # All authenticated users can create users, except admins
    data = request.get_json()
    
    # Only admins can create admin accounts
    if current_user['role'] != 'admin' and data.get('role') == 'admin':
        return jsonify({'message': 'Only admins can create admin accounts'}), 403
    db = get_db()
    
    existing = db.execute('SELECT * FROM users WHERE user_id = ?', (data.get('userId'),)).fetchone()
    if existing:
        db.close()
        return jsonify({'message': 'User ID already exists'}), 400
    
    db.execute('''
        INSERT INTO users (user_id, password, role, name, email)
        VALUES (?, ?, ?, ?, ?)
    ''', (data.get('userId'), data.get('password'), data.get('role'),
          data.get('name'), data.get('email')))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/users/<int:user_id>', methods=['PUT'])
@token_required
def update_user(current_user, user_id):
    # All authenticated users can update users, but not admin accounts
    data = request.get_json()
    db = get_db()
    
    # Check if target user is admin and current user is not admin
    target_user = db.execute('SELECT role FROM users WHERE id = ?', (user_id,)).fetchone()
    if target_user and target_user['role'] == 'admin' and current_user['role'] != 'admin':
        db.close()
        return jsonify({'message': 'Only admins can modify admin accounts'}), 403
    
    if data.get('password'):
        db.execute('''
            UPDATE users SET name = ?, email = ?, password = ?, role = ?
            WHERE id = ?
        ''', (data.get('name'), data.get('email'), data.get('password'),
              data.get('role'), user_id))
    else:
        db.execute('''
            UPDATE users SET name = ?, email = ?, role = ?
            WHERE id = ?
        ''', (data.get('name'), data.get('email'), data.get('role'), user_id))
    
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/api/users/<int:user_id>', methods=['DELETE'])
@token_required
def delete_user(current_user, user_id):
    db = get_db()
    user = db.execute('SELECT user_id, role FROM users WHERE id = ?', (user_id,)).fetchone()
    
    if not user:
        db.close()
        return jsonify({'message': 'User not found'}), 404
        
    if user['role'] == 'admin' and current_user['role'] != 'admin':
        db.close()
        return jsonify({'message': 'Only admins can delete admin accounts'}), 403
    
    if user['user_id'] == current_user['userId']:
        db.close()
        return jsonify({'message': 'Cannot delete own account'}), 400
    
    db.execute('DELETE FROM users WHERE id = ?', (user_id,))
    db.commit()
    db.close()
    
    return jsonify({'success': True})

@app.route('/')
def index():
    return send_from_directory('.', 'login.html')

@app.route('/<path:path>')
def serve_static(path):
    return send_from_directory('.', path)

@app.after_request
def after_request(response):
    response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, post-check=0, pre-check=0, max-age=0'
    response.headers['Pragma'] = 'no-cache'
    response.headers['Expires'] = '-1'
    return response

if __name__ == '__main__':
    init_db()
    app.run(debug=True, host='0.0.0.0', port=5700)