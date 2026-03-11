// Dashboard state
let allClients = [];
let filteredClients = [];
let editingClientId = null;
let statusChart = null;

// Load and display data on page load
document.addEventListener('DOMContentLoaded', async function () {
    const currentUser = getCurrentUser();

    if (!currentUser) {
        window.location.href = 'login.html';
        return;
    }

    // Set user info in header
    document.getElementById('userName').textContent = currentUser.name;
    document.getElementById('userRole').textContent = currentUser.role.toUpperCase();

    // Add role class to body for CSS styling
    document.body.classList.add('role-' + currentUser.role);

    // Load clients from API
    await loadClients();
    displayClients(filteredClients);
    updateStatusChart(filteredClients);

    // Add event listeners
    document.getElementById('filterBtn').addEventListener('click', applyFilters);
    document.getElementById('resetBtn').addEventListener('click', resetFilters);

    const addClientBtn = document.getElementById('addClientBtn');
    if (addClientBtn) {
        addClientBtn.addEventListener('click', openAddClientModal);
    }

    const clientForm = document.getElementById('clientForm');
    if (clientForm) {
        clientForm.addEventListener('submit', saveClient);
    }

    // Add click event to table rows
    document.getElementById('tableBody').addEventListener('click', function (e) {
        if (e.target.classList.contains('btn-edit') || e.target.classList.contains('btn-delete')) {
            return;
        }

        const row = e.target.closest('tr');
        if (row && row.dataset.clientId) {
            window.location.href = `client-detail-new.html?id=${row.dataset.clientId}`;
        }
    });
});

// Load clients from API
async function loadClients() {
    try {
        const data = await apiRequest('/clients');
        allClients = data;
        filteredClients = [...allClients];
    } catch (error) {
        console.error('Error loading clients:', error);
        alert('Error loading clients: ' + error.message);
    }
}

// Display clients in table
function displayClients(clients) {
    const tableBody = document.getElementById('tableBody');
    const currentUser = getCurrentUser();
    tableBody.innerHTML = '';

    if (clients.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="10" style="text-align: center;">No clients found</td></tr>';
        return;
    }

    clients.forEach(client => {
        const row = document.createElement('tr');
        row.dataset.clientId = client.id;

        const statusClass = getStatusClass(client.current_status);
        const workStatusClass = getWorkStatusClass(client.work_status);

        let actionsHtml = '';
        if (currentUser.role === 'admin') {
            actionsHtml = `
                <td class="action-buttons-cell">
                    <button class="btn-edit" onclick="editClient(${client.id})">Edit</button>
                    <button class="btn-delete" onclick="deleteClient(${client.id})">Delete</button>
                </td>
            `;
        }

        row.innerHTML = `
            <td><strong>${client.client_name}</strong></td>
            <td>${client.vendor || '—'}</td>
            <td>${client.progress}%</td>
            <td><span class="${workStatusClass}">${client.work_status}</span></td>
            <td>${client.work_start_date ? formatDate(client.work_start_date) : '—'}</td>
            <td>${client.submission_date ? formatDate(client.submission_date) : '—'}</td>
            <td>${client.certificate_issues}</td>
            <td>${client.expiry_date || '—'}</td>
            ${actionsHtml}
        `;

        tableBody.appendChild(row);
    });
}

function getStatusClass(status) {
    if (status === 'Completed') return 'status-completed';
    if (status === 'In Progress') return 'status-in-progress';
    if (status === 'Not Started' || status === 'Pending') return 'status-pending';
    if (status === 'Resubmitted') return 'status-in-progress';
    return '';
}

function getWorkStatusClass(status) {
    if (status === 'Closed') return 'work-status-closed';
    if (status === 'Open') return 'work-status-open';
    if (status === 'Pending') return 'work-status-pending';
    if (status === 'Reopened') return 'work-status-open';
    return '';
}

function formatDate(dateString) {
    if (!dateString) return '—';
    const date = new Date(dateString);
    return date.toLocaleDateString();
}

// Apply filters
function applyFilters() {
    const startDate = document.getElementById('startDate').value;
    const endDate = document.getElementById('endDate').value;
    const statusFilter = document.getElementById('statusFilter').value;

    filteredClients = allClients.filter(client => {
        let matches = true;

        if (statusFilter !== 'all' && client.current_status !== statusFilter) {
            matches = false;
        }

        if (startDate && client.work_start_date) {
            if (new Date(client.work_start_date) < new Date(startDate)) {
                matches = false;
            }
        }

        if (endDate && client.work_start_date) {
            if (new Date(client.work_start_date) > new Date(endDate)) {
                matches = false;
            }
        }

        return matches;
    });

    displayClients(filteredClients);
    updateStatusChart(filteredClients);
}

// Create/Update pie chart
function updateStatusChart(clients) {
    const statusCounts = {};
    clients.forEach(client => {
        const status = client.current_status || 'Not Started';
        statusCounts[status] = (statusCounts[status] || 0) + 1;
    });

    const labels = Object.keys(statusCounts);
    const data = Object.values(statusCounts);
    const total = clients.length;

    const colors = {
        'Not Started': '#dc3545',
        'Pending': '#ffc107',
        'In Progress': '#17a2b8',
        'Completed': '#28a745',
        'Resubmitted': '#6f42c1'
    };

    const backgroundColors = labels.map(label => colors[label] || '#6c757d');

    if (statusChart) {
        statusChart.destroy();
    }

    const ctx = document.getElementById('statusPieChart');
    if (!ctx) return;

    statusChart = new Chart(ctx, {
        type: 'pie',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: backgroundColors,
                borderWidth: 2,
                borderColor: '#fff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        padding: 15,
                        font: { size: 12 },
                        generateLabels: function (chart) {
                            const data = chart.data;
                            if (data.labels.length && data.datasets.length) {
                                return data.labels.map((label, i) => {
                                    const value = data.datasets[0].data[i];
                                    const percentage = ((value / total) * 100).toFixed(1);
                                    return {
                                        text: `${label}: ${value} (${percentage}%)`,
                                        fillStyle: data.datasets[0].backgroundColor[i],
                                        hidden: false,
                                        index: i
                                    };
                                });
                            }
                            return [];
                        }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function (context) {
                            const label = context.label || '';
                            const value = context.parsed || 0;
                            const percentage = ((value / total) * 100).toFixed(1);
                            return `${label}: ${value} clients (${percentage}%)`;
                        }
                    }
                }
            }
        }
    });

    const statsDiv = document.getElementById('statusStats');
    if (!statsDiv) return;

    let statsHTML = '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">';

    Object.entries(statusCounts).forEach(([status, count]) => {
        const percentage = ((count / total) * 100).toFixed(1);
        const color = colors[status] || '#6c757d';
        statsHTML += `
            <div style="padding: 8px; background: ${color}15; border-left: 3px solid ${color}; border-radius: 4px;">
                <div style="font-weight: bold; color: ${color};">${status}</div>
                <div style="font-size: 16px; font-weight: bold;">${count} <span style="font-size: 12px; color: #666;">(${percentage}%)</span></div>
            </div>
        `;
    });

    statsHTML += '</div>';
    statsHTML += `<div style="margin-top: 15px; padding: 10px; background: #f8f9fa; border-radius: 4px; text-align: center;">
        <strong>Total Clients: ${total}</strong>
    </div>`;

    statsDiv.innerHTML = statsHTML;
}

// Reset filters
function resetFilters() {
    document.getElementById('startDate').value = '';
    document.getElementById('endDate').value = '';
    document.getElementById('statusFilter').value = 'all';

    filteredClients = [...allClients];
    displayClients(filteredClients);
    updateStatusChart(filteredClients);
}

// Open add client modal
function openAddClientModal() {
    editingClientId = null;
    document.getElementById('modalTitle').textContent = 'Add New Client';
    document.getElementById('clientForm').reset();
    document.getElementById('clientModal').style.display = 'block';
}

// Close client modal
function closeClientModal() {
    document.getElementById('clientModal').style.display = 'none';
    document.getElementById('clientForm').reset();
    editingClientId = null;
}

// Edit client
async function editClient(clientId) {
    try {
        const client = await apiRequest(`/clients/${clientId}`);

        editingClientId = clientId;
        document.getElementById('modalTitle').textContent = 'Edit Client';

        document.getElementById('clientName').value = client.client_name || '';
        document.getElementById('vendor').value = client.vendor || '';
        document.getElementById('location').value = client.location || '';
        document.getElementById('quickNotes').value = client.quick_notes || '';
        document.getElementById('expiryDate').value = client.expiry_date || '';

        document.getElementById('clientModal').style.display = 'block';
    } catch (error) {
        alert('Error loading client: ' + error.message);
    }
}

// Save client
async function saveClient(e) {
    e.preventDefault();

    const clientData = {
        clientName: document.getElementById('clientName').value.trim(),
        vendor: document.getElementById('vendor').value,
        location: document.getElementById('location').value.trim(),
        quickNotes: document.getElementById('quickNotes').value.trim(),
        expiryDate: document.getElementById('expiryDate').value
    };

    if (!clientData.clientName || !clientData.vendor) {
        alert('Please fill in Client Name and Vendor');
        return;
    }

    try {
        if (editingClientId) {
            await apiRequest(`/clients/${editingClientId}`, {
                method: 'PUT',
                body: JSON.stringify(clientData)
            });
        } else {
            await apiRequest('/clients', {
                method: 'POST',
                body: JSON.stringify(clientData)
            });
        }

        await loadClients();
        filteredClients = [...allClients];
        displayClients(filteredClients);
        updateStatusChart(filteredClients);
        closeClientModal();

        showMessage('Client saved successfully!');
    } catch (error) {
        alert('Error saving client: ' + error.message);
    }
}

// Delete client
async function deleteClient(clientId) {
    if (!confirm('Are you sure you want to delete this client?')) {
        return;
    }

    try {
        await apiRequest(`/clients/${clientId}`, { method: 'DELETE' });
        await loadClients();
        filteredClients = [...allClients];
        displayClients(filteredClients);
        updateStatusChart(filteredClients);
        showMessage('Client deleted successfully!');
    } catch (error) {
        alert('Error deleting client: ' + error.message);
    }
}

// Show message
function showMessage(message) {
    const messageDiv = document.getElementById('formMessage');
    if (messageDiv) {
        messageDiv.textContent = message;
        messageDiv.style.display = 'block';
        setTimeout(() => {
            messageDiv.style.display = 'none';
        }, 3000);
    }
}

// Make functions available globally
window.editClient = editClient;
window.deleteClient = deleteClient;
window.closeClientModal = closeClientModal;