-- Database Schema for Client Work Status Management System with File Attachments

-- Users table
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'worker')),
    name TEXT NOT NULL,
    email TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Clients table
CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_name TEXT NOT NULL,
    vendor TEXT CHECK(vendor IN ('ARAMCO', 'SABIC', 'Other')),
    location TEXT,
    quick_notes TEXT,
    evidence_folder TEXT,
    reports_folder TEXT,
    current_status TEXT DEFAULT 'Not Started' CHECK(current_status IN ('Not Started', 'In Progress', 'Completed', 'Resubmitted')),
    work_status TEXT DEFAULT 'Pending' CHECK(work_status IN ('Pending', 'Open', 'Closed', 'Reopened')),
    progress INTEGER DEFAULT 0 CHECK(progress >= 0 AND progress <= 100),
    certificate_issues TEXT DEFAULT 'No' CHECK(certificate_issues IN ('Yes', 'No')),
    work_start_date TIMESTAMP,
    submission_date TIMESTAMP,
    expiry_date DATE,
    is_started BOOLEAN DEFAULT 0,
    is_submitted BOOLEAN DEFAULT 0,
    is_finished BOOLEAN DEFAULT 0,
    can_resubmit BOOLEAN DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- POC (Point of Contact) table
CREATE TABLE IF NOT EXISTS poc (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    number TEXT NOT NULL,
    email TEXT,
    designation TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

-- Standard Controls Master List
CREATE TABLE IF NOT EXISTS standard_controls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    control_no TEXT UNIQUE NOT NULL,
    control_name TEXT NOT NULL,
    is_mandatory BOOLEAN DEFAULT 1,
    display_order INTEGER
);

-- Client Controls
CREATE TABLE IF NOT EXISTS client_controls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    control_no TEXT NOT NULL,
    control_name TEXT NOT NULL,
    assigned_to TEXT,
    status TEXT DEFAULT 'Not Started' CHECK(status IN ('Not Started', 'Pending', 'In Progress', 'Completed')),
    date DATE,
    remarks TEXT,
    is_additional BOOLEAN DEFAULT 0,
    buying_price DECIMAL(10, 2),
    selling_price DECIMAL(10, 2),
    invoice_file TEXT,
    submitted_date DATE,
    is_locked BOOLEAN DEFAULT 0,
    display_order INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

-- Special Controls Table (Audit Meeting and Document Submission)
CREATE TABLE IF NOT EXISTS special_controls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    control_type TEXT NOT NULL CHECK(control_type IN ('Audit Meeting', 'Document Submission')),
    status TEXT DEFAULT 'Pending',
    remarks TEXT,
    updated_by TEXT,
    updated_date DATETIME,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

-- File Attachments table - NEW
CREATE TABLE IF NOT EXISTS file_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    control_id INTEGER,
    special_control_id INTEGER,
    file_name TEXT NOT NULL,
    original_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_size INTEGER,
    file_type TEXT,
    uploaded_by TEXT NOT NULL,
    upload_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    description TEXT,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
    FOREIGN KEY (control_id) REFERENCES client_controls(id) ON DELETE CASCADE,
    FOREIGN KEY (special_control_id) REFERENCES special_controls(id) ON DELETE CASCADE,
    CHECK (
        (control_id IS NOT NULL AND special_control_id IS NULL) OR
        (control_id IS NULL AND special_control_id IS NOT NULL)
    )
);

-- Edit History table
CREATE TABLE IF NOT EXISTS edit_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    action TEXT NOT NULL,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

-- Session Logs table
CREATE TABLE IF NOT EXISTS session_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('login', 'logout')),
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Checklist Items table
CREATE TABLE IF NOT EXISTS checklist_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    section TEXT NOT NULL,
    subsection TEXT,
    item_name TEXT NOT NULL,
    is_checked INTEGER DEFAULT 0,
    checked_by TEXT,
    checked_date DATETIME,
    notes TEXT,
    display_order INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_checklist_client ON checklist_items(client_id);
CREATE INDEX IF NOT EXISTS idx_file_attachments_control ON file_attachments(control_id);
CREATE INDEX IF NOT EXISTS idx_file_attachments_special ON file_attachments(special_control_id);
CREATE INDEX IF NOT EXISTS idx_file_attachments_client ON file_attachments(client_id);

-- Insert standard controls (excluding TPC-24)
INSERT INTO standard_controls (control_no, control_name, is_mandatory, display_order) VALUES
('TPC-1', 'Acceptable Use Policy', 1, 1),
('TPC-2', 'Password Requirements', 1, 2),
('TPC-3', 'Password Disclosure Policy', 1, 3),
('TPC-4', 'Remote Access MFA', 1, 4),
('TPC-5', 'Cloud Access MFA', 1, 5),
('TPC-6', 'SA Credentials Management', 1, 6),
('TPC-7', 'Cybersecurity Training', 1, 7),
('TPC-8', 'No Personal Email', 1, 8),
('TPC-9', 'Data Disclosure Restriction', 1, 9),
('TPC-10', 'Assets Password Protection', 1, 10),
('TPC-11', 'Patch Management', 1, 11),
('TPC-12', 'Antivirus Protection', 1, 12),
('TPC-13', 'SPF on Mail Server', 1, 13),
('TPC-14', 'SPF for Incoming', 1, 14),
('TPC-15', 'SPF on DNS', 1, 15),
('TPC-16', 'Anti-spam Protection', 1, 16),
('TPC-17', 'Private Email Domain', 1, 17),
('TPC-18', 'Offboarding Process', 1, 18),
('TPC-19', 'Data Sanitization', 1, 19),
('TPC-20', 'Obtain CCC', 1, 20),
('TPC-22', 'Endpoint Firewall', 1, 21),
('TPC-23', 'Incident Management', 1, 22);

-- Insert default users
INSERT INTO users (user_id, password, role, name, email) VALUES
('admin001', 'admin123', 'admin', 'Admin User', 'admin@company.com'),
('worker001', 'worker123', 'worker', 'John Worker', 'worker@company.com');

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_client_controls_client_id ON client_controls(client_id);
CREATE INDEX IF NOT EXISTS idx_poc_client_id ON poc(client_id);
CREATE INDEX IF NOT EXISTS idx_edit_history_client_id ON edit_history(client_id);