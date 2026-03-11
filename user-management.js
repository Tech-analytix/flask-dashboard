// User management state
let allUsers = [];
let allClients = [];
let editingUserId = null;

document.addEventListener('DOMContentLoaded', async function () {
    const currentUser = getCurrentUser();

    if (!currentUser) {
        window.location.href = 'login.html';
        return;
    }

    // Removed role check -- all users can access user management

    // Set user info in header
    document.getElementById('userName').textContent = currentUser.name;
    document.getElementById('userRole').textContent = currentUser.role.toUpperCase();

    // Load data
    await loadUsers();
    await loadClients();
    displayUsers(allUsers);

    // Add event listeners
    document.getElementById('addUserBtn').addEventListener('click', openAddUserModal);
    document.getElementById('userForm').addEventListener('submit', saveUser);
    document.getElementById('editUserForm').addEventListener('submit', updateUser);
});

// Load all users
async function loadUsers() {
    try {
        const data = await apiRequest('/users');
        allUsers = data;
    } catch (error) {
        console.error('Error loading users:', error);
        alert('Error loading users: ' + error.message);
    }
}

// Load all clients for dropdown
async function loadClients() {
    try {
        const data = await apiRequest('/clients');
        allClients = data;
    } catch (error) {
        console.error('Error loading clients:', error);
    }
}

// Display users in table
function displayUsers(users) {
    const tableBody = document.getElementById('tableBody');
    tableBody.innerHTML = '';

    if (users.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="7" style="text-align: center;">No users found</td></tr>';
        return;
    }

    users.forEach(user => {
        const row = document.createElement('tr');

        // Find linked client name
        let linkedClientName = '—';
        if (user.client_id) {
            const client = allClients.find(c => c.id === user.client_id);
            linkedClientName = client ? client.client_name : `Client ID: ${user.client_id}`;
        }

        // Role badge styling
        let roleClass = '';
        if (user.role === 'admin') roleClass = 'status-completed';
        if (user.role === 'worker') roleClass = 'status-in-progress';
        if (user.role === 'client') roleClass = 'status-pending';

        row.innerHTML = `
            <td><strong>${user.user_id}</strong></td>
            <td>${user.name}</td>
            <td>${user.email || '—'}</td>
            <td><span class="${roleClass}">${user.role.toUpperCase()}</span></td>
            <td>${formatDate(user.created_at)}</td>
            <td class="action-buttons-cell">
                <button class="btn-edit" onclick="editUser(${user.id})">Edit</button>
                <button class="btn-delete" onclick="deleteUser(${user.id}, '${user.user_id}')">Delete</button>
            </td>
        `;

        tableBody.appendChild(row);
    });
}

// Open add user modal
function openAddUserModal() {
    document.getElementById('modalTitle').textContent = 'Add New User';
    document.getElementById('userForm').reset();

    // Hide 'Admin' role option for workers creating users
    const currentUser = getCurrentUser();
    const roleSelect = document.getElementById('newUserRole');
    for (let i = 0; i < roleSelect.options.length; i++) {
        if (roleSelect.options[i].value === 'admin') {
            roleSelect.options[i].disabled = (currentUser.role === 'worker');
            // Add a visual cue
            if (currentUser.role === 'worker') {
                roleSelect.options[i].textContent = 'Admin (Restricted)';
            }
        }
    }

    document.getElementById('userModal').style.display = 'block';
}

// Close add user modal
function closeUserModal() {
    document.getElementById('userModal').style.display = 'none';
    document.getElementById('userForm').reset();
    document.getElementById('formMessage').style.display = 'none';
    document.getElementById('formError').style.display = 'none';
}

// Toggle client selection based on role
function toggleClientSelection() {
    const role = document.getElementById('newUserRole').value;
    const clientGroup = document.getElementById('clientSelectionGroup');
    const linkedClientSelect = document.getElementById('linkedClient');

    if (role === 'client') {
        clientGroup.style.display = 'block';
        linkedClientSelect.required = true;
    } else {
        clientGroup.style.display = 'none';
        linkedClientSelect.required = false;
        linkedClientSelect.value = '';
    }
}

// Populate client dropdown
function populateClientDropdown(selectId) {
    const select = document.getElementById(selectId);
    select.innerHTML = '<option value="">Select Client</option>';

    allClients.forEach(client => {
        const option = document.createElement('option');
        option.value = client.id;
        option.textContent = client.client_name;
        select.appendChild(option);
    });
}

// Save new user
async function saveUser(e) {
    e.preventDefault();

    const userData = {
        userId: document.getElementById('newUserId').value.trim(),
        name: document.getElementById('newUserName').value.trim(),
        email: document.getElementById('userEmail').value.trim(),
        role: document.getElementById('newUserRole').value,
        password: document.getElementById('userPassword').value,
    };

    // Validation
    if (userData.password.length < 6) {
        showError('formError', 'Password should be at least 6 characters.');
        return;
    }

    if (userData.role === 'client' && !userData.clientId) {
        showError('formError', 'Please select a client to link this user to.');
        return;
    }

    try {
        await apiRequest('/users', {
            method: 'POST',
            body: JSON.stringify(userData)
        });

        await loadUsers();
        displayUsers(allUsers);
        closeUserModal();
        showMessage('User created successfully!');
    } catch (error) {
        showError('formError', error.message || 'Error creating user');
    }
}

// Edit user
async function editUser(userId) {
    const user = allUsers.find(u => u.id === userId);
    if (!user) return;

    // Prevent workers from opening the edit modal for admins
    const currentUser = getCurrentUser();
    if (currentUser.role === 'worker' && user.role === 'admin') {
        alert('Workers cannot edit admin accounts.');
        return;
    }

    editingUserId = userId;

    document.getElementById('editUserId').value = user.user_id;
    document.getElementById('editUserName').value = user.name;
    document.getElementById('editUserEmail').value = user.email || '';
    document.getElementById('editUserRole').value = user.role.toUpperCase();
    document.getElementById('editUserPassword').value = '';

    // Populate client dropdown
    populateClientDropdown('editLinkedClient');

    document.getElementById('editUserModal').style.display = 'block';
}

// Close edit user modal
function closeEditUserModal() {
    document.getElementById('editUserModal').style.display = 'none';
    document.getElementById('editUserForm').reset();
    document.getElementById('editFormMessage').style.display = 'none';
    document.getElementById('editFormError').style.display = 'none';
    editingUserId = null;
}

// Update user
async function updateUser(e) {
    e.preventDefault();

    const user = allUsers.find(u => u.id === editingUserId);

    const userData = {
        name: document.getElementById('editUserName').value.trim(),
        email: document.getElementById('editUserEmail').value.trim(),
        role: user.role, // Role cannot be changed in edit
        password: document.getElementById('editUserPassword').value,
    };

    try {
        await apiRequest(`/users/${editingUserId}`, {
            method: 'PUT',
            body: JSON.stringify(userData)
        });

        await loadUsers();
        displayUsers(allUsers);
        closeEditUserModal();
        showMessage('User updated successfully!');
    } catch (error) {
        showError('editFormError', error.message || 'Error updating user');
    }
}

// Delete user
async function deleteUser(userId, userIdString) {
    const currentUser = getCurrentUser();

    if (userIdString === currentUser.userId) {
        alert('You cannot delete your own account!');
        return;
    }

    if (!confirm(`Delete user "${userIdString}"? This action cannot be undone.`)) {
        return;
    }

    try {
        await apiRequest(`/users/${userId}`, { method: 'DELETE' });
        await loadUsers();
        displayUsers(allUsers);
        showMessage('User deleted successfully!');
    } catch (error) {
        alert('Error deleting user: ' + error.message);
    }
}

// Helper functions
function formatDate(dateString) {
    if (!dateString) return '—';
    const date = new Date(dateString);
    return date.toLocaleString();
}

function showMessage(message) {
    const messageDiv = document.createElement('div');
    messageDiv.className = 'success-message';
    messageDiv.style.display = 'block';
    messageDiv.style.position = 'fixed';
    messageDiv.style.top = '20px';
    messageDiv.style.right = '20px';
    messageDiv.style.padding = '15px 25px';
    messageDiv.style.backgroundColor = '#d4edda';
    messageDiv.style.color = '#155724';
    messageDiv.style.borderRadius = '5px';
    messageDiv.style.boxShadow = '0 2px 10px rgba(0,0,0,0.2)';
    messageDiv.style.zIndex = '10000';
    messageDiv.textContent = message;

    document.body.appendChild(messageDiv);

    setTimeout(() => {
        messageDiv.remove();
    }, 3000);
}

function showError(elementId, message) {
    const errorDiv = document.getElementById(elementId);
    errorDiv.textContent = message;
    errorDiv.style.display = 'block';

    setTimeout(() => {
        errorDiv.style.display = 'none';
    }, 5000);
}

// Make functions available globally
window.editUser = editUser;
window.deleteUser = deleteUser;
window.closeUserModal = closeUserModal;
window.closeEditUserModal = closeEditUserModal;
window.toggleClientSelection = toggleClientSelection;