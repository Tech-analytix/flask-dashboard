// API Base URL - use current origin so it works on any port
const API_URL = window.location.origin + '/api';

// Get token from localStorage
function getToken() {
    return localStorage.getItem('authToken');
}

// Set token in localStorage
function setToken(token) {
    localStorage.setItem('authToken', token);
}

// Remove token
function removeToken() {
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');
}

// Get current user from localStorage
function getCurrentUser() {
    const userStr = localStorage.getItem('currentUser');
    return userStr ? JSON.parse(userStr) : null;
}

// API request helper
async function apiRequest(endpoint, options = {}) {
    const token = getToken();

    const config = {
        headers: {
            'Content-Type': 'application/json',
            ...(token && { 'Authorization': `Bearer ${token}` })
        },
        ...options
    };

    const response = await fetch(`${API_URL}${endpoint}`, config);

    if (response.status === 401) {
        // Unauthorized - redirect to login
        removeToken();
        window.location.href = 'login.html';
        return;
    }

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Request failed');
    }

    return data;
}

// Login function
async function login(userId, password) {
    try {
        const response = await fetch(`${API_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, password })
        });

        const data = await response.json();

        if (data.success) {
            setToken(data.token);
            localStorage.setItem('currentUser', JSON.stringify(data.user));
            return { success: true, user: data.user };
        } else {
            return { success: false, message: data.message };
        }
    } catch (error) {
        return { success: false, message: 'Login failed: ' + error.message };
    }
}

// Logout function
async function logout() {
    try {
        await apiRequest('/logout', { method: 'POST' });
    } catch (error) {
        console.error('Logout error:', error);
    }

    removeToken();
    window.location.href = 'login.html';
}

// Check if user is authenticated
function isAuthenticated() {
    return getToken() !== null;
}

// Check authorization for actions
function hasPermission(action) {
    const user = getCurrentUser();
    if (!user) return false;

    const permissions = {
        'admin': ['view', 'add', 'edit', 'delete', 'viewAll', 'reopen'],
        'worker': ['view', 'add', 'edit', 'viewAll'],
        'client': ['view']
    };

    return permissions[user.role]?.includes(action) || false;
}

// Protect pages - redirect to login if not authenticated
function protectPage() {
    if (!isAuthenticated() && !window.location.pathname.includes('login.html')) {
        window.location.href = 'login.html';
    }
}

// Initialize on login page
if (window.location.pathname.includes('login.html') || window.location.pathname.endsWith('/')) {
    document.addEventListener('DOMContentLoaded', function () {
        const loginForm = document.getElementById('loginForm');

        if (loginForm) {
            loginForm.addEventListener('submit', async function (e) {
                e.preventDefault();

                const userId = document.getElementById('userId').value;
                const password = document.getElementById('password').value;
                const errorMessage = document.getElementById('errorMessage');

                const result = await login(userId, password);

                if (result.success) {
                    window.location.href = 'dashboard-new.html';
                } else {
                    errorMessage.textContent = result.message;
                    errorMessage.style.display = 'block';
                }
            });
        }
    });
}

// Call this on every protected page
if (!window.location.pathname.includes('login.html')) {
    protectPage();
}