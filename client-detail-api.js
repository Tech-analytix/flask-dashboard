const urlParams = new URLSearchParams(window.location.search);
const clientId = parseInt(urlParams.get('id'));

let client = null;
let editingPocIndex = null;
let currentRemarksControlId = null;
let currentSpecialControlId = null;

document.addEventListener('DOMContentLoaded', async function () {
    const currentUser = getCurrentUser();

    if (!currentUser) {
        window.location.href = 'login.html';
        return;
    }

    document.getElementById('userName').textContent = currentUser.name;
    document.getElementById('userRole').textContent = currentUser.role.toUpperCase();
    document.body.classList.add('role-' + currentUser.role);

    await loadClient();

    const pendingLink = document.getElementById('pendingLink');
    if (pendingLink) {
        pendingLink.addEventListener('click', function (e) {
            e.preventDefault();
            filterPendingWorks();
        });
    }

    const showAllLink = document.getElementById('showAllLink');
    if (showAllLink) {
        showAllLink.addEventListener('click', function (e) {
            e.preventDefault();
            showAllWorks();
        });
    }

    const addPocBtn = document.getElementById('addPocBtn');
    if (addPocBtn) {
        addPocBtn.addEventListener('click', openAddPocModal);
    }

    const addAdditionalBtn = document.getElementById('addAdditionalControlBtn');
    if (addAdditionalBtn) {
        addAdditionalBtn.addEventListener('click', openAdditionalPurchaseModal);
    }

    document.getElementById('pocForm').addEventListener('submit', savePoc);
    document.getElementById('additionalPurchaseForm').addEventListener('submit', saveAdditionalPurchase);
});

async function loadClient() {
    try {
        const data = await apiRequest(`/clients/${clientId}`);
        client = data;
        displayClientDetails(client);
        displayPocSection(client);
        displayEditHistory(client);
        updateProjectButtons(client);
        manageEditingControls(client);

        if (client.is_started) {
            document.getElementById('controlsContainer').style.display = 'block';
            displayControls(client.controls || []);
            displaySpecialControls(client.specialControls || []);
        }
    } catch (error) {
        console.error('Error loading client:', error);
        document.querySelector('.detail-container').innerHTML =
            '<h2>Client not found</h2><a href="dashboard-new.html" class="back-link">Back to Dashboard</a>';
    }
}

function manageEditingControls(client) {
    const currentUser = getCurrentUser();
    const isProjectClosed = client.is_finished && !client.can_resubmit;
    const canEdit = !isProjectClosed;

    const addAdditionalBtn = document.getElementById('addAdditionalControlBtn');
    if (addAdditionalBtn) {
        addAdditionalBtn.style.display = (canEdit && client.is_started) ? 'inline-block' : 'none';
    }

    const addPocBtn = document.getElementById('addPocBtn');
    if (addPocBtn) {
        addPocBtn.style.display = canEdit ? 'inline-block' : 'none';
    }

    // Hide all edit buttons (Location, Quick Notes, Folder Links) when project is closed
    document.querySelectorAll('.btn-edit').forEach(btn => {
        btn.style.display = canEdit ? 'inline-block' : 'none';
    });

    // Hide checklist edit capability when closed
    const checklistBtn = document.getElementById('checklistBtn');
    if (checklistBtn) {
        checklistBtn.style.display = (client.is_started) ? 'inline-block' : 'none';
    }
}

function displayClientDetails(client) {
    document.getElementById('clientName').textContent = client.client_name;

    const clientInfoDiv = document.getElementById('clientInfo');
    clientInfoDiv.innerHTML = `
        <div class="info-card">
            <div class="info-label">Current Status</div>
            <div class="info-value" style="color: ${getStatusColor(client.current_status)}">${client.current_status}</div>
        </div>
        <div class="info-card">
            <div class="info-label">Vendor</div>
            <div class="info-value">${client.vendor}</div>
        </div>
        <div class="info-card">
            <div class="info-label">Progress</div>
            <div class="info-value">${client.progress}%</div>
        </div>
        <div class="info-card">
            <div class="info-label">Work Status</div>
            <div class="info-value">${client.work_status}</div>
        </div>
        <div class="info-card">
            <div class="info-label">Work Start Date</div>
            <div class="info-value">${client.work_start_date ? formatDate(client.work_start_date) : 'Not Started'}</div>
        </div>
        <div class="info-card">
            <div class="info-label">Submission Date</div>
            <div class="info-value">${client.submission_date ? formatDate(client.submission_date) : 'Not Submitted'}</div>
        </div>
        <div class="info-card">
            <div class="info-label">Certificate Issues</div>
            <div class="info-value" style="color: ${client.certificate_issues === 'Yes' ? '#dc3545' : '#28a745'}">${client.certificate_issues}</div>
        </div>
        <div class="info-card">
            <div class="info-label">Expiry Date</div>
            <div class="info-value">${client.expiry_date || '—'}</div>
        </div>
    `;

    document.getElementById('location').textContent = client.location || 'Not specified';
    document.getElementById('quickNotes').textContent = client.quick_notes || 'No notes';

    const folderLinksDiv = document.getElementById('folderLinks');
    folderLinksDiv.innerHTML = `
        <a href="${client.evidence_folder || '#'}" class="folder-link" target="_blank">Evidence Folder</a>
        <a href="${client.reports_folder || '#'}" class="folder-link" target="_blank">Reports Folder</a>
    `;
}

function updateProjectButtons(client) {
    const actionsDiv = document.getElementById('projectActions');
    const statusMsg = document.getElementById('projectStatusMessage');
    const currentUser = getCurrentUser();

    actionsDiv.innerHTML = '';
    statusMsg.style.display = 'none';

    if (!client.is_started) {
        actionsDiv.innerHTML = '<button class="btn-success" onclick="startProject()">Start Project</button>';
        return;
    }

    if (client.is_started && !client.is_finished && !client.can_resubmit) {
        const allCompleted = checkAllControlsCompleted(client.controls);
        actionsDiv.innerHTML = `<button class="btn-primary" onclick="submitProject()" ${allCompleted ? '' : 'disabled'}>Submit Project</button>`;

        if (!allCompleted) {
            statusMsg.innerHTML = '⚠️ <strong>Complete all controls to submit</strong>';
            statusMsg.style.display = 'block';
            statusMsg.style.backgroundColor = '#fff3cd';
            statusMsg.style.color = '#856404';
            statusMsg.style.borderLeft = '4px solid #ffc107';
        } else {
            statusMsg.innerHTML = '✅ <strong>Ready to submit</strong>';
            statusMsg.style.display = 'block';
            statusMsg.style.backgroundColor = '#d4edda';
            statusMsg.style.color = '#155724';
            statusMsg.style.borderLeft = '4px solid #28a745';
        }
        return;
    }

    if (client.is_finished && !client.can_resubmit) {
        if (currentUser.role === 'admin') {
            actionsDiv.innerHTML = '<button class="btn-danger" onclick="restartProject()">Restart Project</button>';
        }
        statusMsg.innerHTML = '🔒 <strong>Project closed</strong>';
        statusMsg.style.display = 'block';
        statusMsg.style.backgroundColor = '#d4edda';
        statusMsg.style.color = '#155724';
        statusMsg.style.borderLeft = '4px solid #28a745';
        return;
    }

    if (client.can_resubmit) {
        const allCompleted = checkAllControlsCompleted(client.controls);
        actionsDiv.innerHTML = `
            <button class="btn-primary" onclick="submitProject()" ${allCompleted ? '' : 'disabled'}>Submit Project</button>
        `;
        statusMsg.innerHTML = allCompleted ? '✅ <strong>Ready to resubmit</strong>' : '🔄 <strong>Complete controls to resubmit</strong>';
        statusMsg.style.display = 'block';
        statusMsg.style.backgroundColor = allCompleted ? '#d4edda' : '#fff3cd';
        statusMsg.style.color = allCompleted ? '#155724' : '#856404';
        statusMsg.style.borderLeft = allCompleted ? '4px solid #28a745' : '4px solid #ffc107';
    }
}

function checkAllControlsCompleted(controls) {
    if (!controls || controls.length === 0) return false;
    // Check standard controls
    const standardControls = controls.filter(c => !c.is_additional);
    if (standardControls.length === 0) return false;
    const allStandardComplete = standardControls.every(c => c.status === 'Completed');
    // Check additional purchases too
    const additionalControls = controls.filter(c => c.is_additional);
    const allAdditionalComplete = additionalControls.every(c => c.status === 'Completed');
    // Check special controls (excluding TPC-24)
    const specialControls = (client.specialControls || []).filter(sc => sc.control_type !== 'TPC-24');
    const allSpecialComplete = specialControls.every(sc => {
        if (sc.control_type === 'Audit Meeting') {
            return sc.status === 'Done' || sc.status === 'Re-Scheduled';
        }
        // Document Submission and any others require Completed
        return sc.status === 'Completed';
    });
    return allStandardComplete && allAdditionalComplete && allSpecialComplete;
}

async function startProject() {
    if (!confirm('Start this project?')) return;

    try {
        await apiRequest(`/clients/${clientId}/start`, { method: 'POST' });
        await loadClient();
        alert('Project started!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

async function submitProject() {
    if (!confirm('Submit this project?')) return;

    try {
        const result = await apiRequest(`/clients/${clientId}/submit`, { method: 'POST' });
        if (result.success) {
            await loadClient();
            alert('Project submitted!');
        }
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

async function restartProject() {
    if (!confirm('Reopen this project?')) return;

    try {
        await apiRequest(`/clients/${clientId}/reopen`, { method: 'POST' });
        await loadClient();
        alert('Project reopened!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

function displayControls(controls, showAll = true) {
    const tableBody = document.getElementById('controlsTableBody');
    const currentUser = getCurrentUser();
    tableBody.innerHTML = '';

    const standardControls = controls.filter(c => !c.is_additional);
    const additionalControls = controls.filter(c => c.is_additional);

    const controlsToShow = showAll ? standardControls : standardControls.filter(c => c.status !== 'Completed');

    if (controlsToShow.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="6" style="text-align: center;">No controls</td></tr>';
    } else {
        const isProjectClosed = client.is_finished && !client.can_resubmit;
        const canEdit = !isProjectClosed;

        controlsToShow.forEach(control => {
            const row = document.createElement('tr');
            const statusClass = control.status === 'Completed' ? 'status-completed-cell' : '';

            let statusHtml = '';
            if (canEdit && !control.is_locked) {
                statusHtml = `
                    <select onchange="updateControlStatus(${control.id}, this.value)" style="padding: 8px; width: 100%;">
                        <option value="Not Started" ${control.status === 'Not Started' ? 'selected' : ''}>Not Started</option>
                        <option value="Pending" ${control.status === 'Pending' ? 'selected' : ''}>Pending</option>
                        <option value="In Progress" ${control.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                        <option value="Completed" ${control.status === 'Completed' ? 'selected' : ''}>Completed</option>
                    </select>
                `;
            } else {
                statusHtml = `<span class="${statusClass}">${control.status}</span>`;
            }

            let remarksHtml = '';
            if (canEdit && !control.is_locked) {
                remarksHtml = `
                    <button class="btn-secondary" onclick="openRemarksModal(${control.id}, '${(control.remarks || '').replace(/'/g, "\\'")}')">
                        ${control.remarks ? '📝 Edit' : '➕ Add'} Remarks
                    </button>
                    ${control.remarks ? `<div style="font-size:12px;color:#555;margin-top:4px;max-width:200px;word-break:break-word;">${control.remarks}</div>` : ''}
                `;
            } else {
                remarksHtml = `<span style="font-size:13px;color:#555;">${control.remarks || '—'}</span>`;
            }

            row.innerHTML = `
                <td>${control.control_no}</td>
                <td>${control.control_name}</td>
                <td>${control.assigned_to || '—'}</td>
                <td>${statusHtml}</td>
                <td>${control.date || '—'}</td>
                <td>${remarksHtml}</td>
            `;

            tableBody.appendChild(row);
        });
    }

    displayAdditionalPurchases(additionalControls);
}

function displayAdditionalPurchases(purchases) {
    const container = document.getElementById('additionalControlsContainer');
    const tableBody = document.getElementById('additionalControlsTableBody');
    const currentUser = getCurrentUser();

    if (purchases.length === 0) {
        container.style.display = 'none';
        return;
    }

    container.style.display = 'block';
    tableBody.innerHTML = '';

    const isProjectClosed = client.is_finished && !client.can_resubmit;
    const canEdit = !isProjectClosed;

    purchases.forEach(purchase => {
        const row = document.createElement('tr');
        const statusClass = purchase.status === 'Completed' ? 'status-completed-cell' : '';

        let statusHtml = '';
        if (canEdit && !purchase.is_locked) {
            statusHtml = `
                <select onchange="updateControlStatus(${purchase.id}, this.value)" style="padding: 8px; width:100%;">
                    <option value="Not Started" ${purchase.status === 'Not Started' ? 'selected' : ''}>Not Started</option>
                    <option value="Pending" ${purchase.status === 'Pending' ? 'selected' : ''}>Pending</option>
                    <option value="In Progress" ${purchase.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                    <option value="Completed" ${purchase.status === 'Completed' ? 'selected' : ''}>Completed</option>
                </select>
            `;
        } else {
            statusHtml = `<span class="${statusClass}">${purchase.status}</span>`;
        }

        // Invoice always shows link if file exists (persists after save/submit/complete)
        let invoiceHtml = '—';
        if (purchase.invoice_file) {
            invoiceHtml = `<a href="/uploads/${purchase.invoice_file}" target="_blank" style="color:#667eea;font-weight:600;">📄 View</a>`;
        }

        // Remarks always shown as text; also shows edit button if editable
        let remarksHtml = '';
        if (canEdit && !purchase.is_locked) {
            remarksHtml = `
                <button class="btn-secondary" onclick="openRemarksModal(${purchase.id}, '${(purchase.remarks || '').replace(/'/g, "\\'")}')">
                    ${purchase.remarks ? '📝 Edit' : '➕ Add'}
                </button>
                ${purchase.remarks ? `<div style="font-size:12px;color:#555;margin-top:4px;max-width:160px;word-break:break-word;">${purchase.remarks}</div>` : ''}
            `;
        } else {
            remarksHtml = `<span style="font-size:13px;color:#555;">${purchase.remarks || '—'}</span>`;
        }

        // Service and Type come from control_name and assigned_to fields respectively
        const serviceDisplay = purchase.control_name || '—';
        const typeDisplay = purchase.assigned_to || '—';

        let actionsHtml = '';
        if (canEdit && currentUser.role === 'admin') {
            actionsHtml = `<td><button class="btn-delete" onclick="deleteAdditionalPurchase(${purchase.id})">Delete</button></td>`;
        } else {
            actionsHtml = '<td>—</td>';
        }

        row.innerHTML = `
            <td>${serviceDisplay}</td>
            <td>${typeDisplay}</td>
            <td>${purchase.buying_price || '—'}</td>
            <td>${purchase.selling_price || '—'}</td>
            <td>${purchase.submitted_date || '—'}</td>
            <td>${statusHtml}</td>
            <td>${invoiceHtml}</td>
            <td>${remarksHtml}</td>
            ${actionsHtml}
        `;

        tableBody.appendChild(row);
    });
}

async function updateControlStatus(controlId, newStatus) {
    try {
        // Only send 'status' key so backend preserves existing remarks
        await apiRequest(`/controls/${controlId}`, {
            method: 'PUT',
            body: JSON.stringify({ status: newStatus })
        });
        await loadClient();
    } catch (error) {
        alert('Error: ' + error.message);
        await loadClient();
    }
}

function openRemarksModal(controlId, currentRemarks) {
    currentRemarksControlId = controlId;
    document.getElementById('remarksText').value = currentRemarks;
    document.getElementById('remarksModal').style.display = 'block';
}

function closeRemarksModal() {
    document.getElementById('remarksModal').style.display = 'none';
    currentRemarksControlId = null;
}

async function saveRemarks(e) {
    e.preventDefault();
    const remarks = document.getElementById('remarksText').value;

    try {
        await apiRequest(`/controls/${currentRemarksControlId}`, {
            method: 'PUT',
            body: JSON.stringify({ remarks: remarks })
        });
        await loadClient();
        closeRemarksModal();
        alert('Remarks saved!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

function displaySpecialControls(specialControls) {
    const tableBody = document.getElementById('specialControlsTableBody');
    const currentUser = getCurrentUser();

    if (!tableBody) return;
    tableBody.innerHTML = '';

    if (specialControls.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="4" style="text-align: center;">Special controls will appear after starting</td></tr>';
        return;
    }

    const isProjectClosed = client.is_finished && !client.can_resubmit;
    const canEdit = !isProjectClosed;

    // Filter out TPC-24 from display
    const filteredControls = specialControls.filter(c => c.control_type !== 'TPC-24');

    if (filteredControls.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="4" style="text-align: center;">Special controls will appear after starting</td></tr>';
        return;
    }

    filteredControls.forEach(control => {
        const row = document.createElement('tr');

        let statusOptions = [];
        if (control.control_type === 'Audit Meeting') {
            statusOptions = ['Pending', 'Scheduled', 'Done', 'Re-Scheduled'];
        } else {
            statusOptions = ['Not Started', 'Pending', 'In Progress', 'Completed'];
        }

        const isLocked = (control.control_type === 'Audit Meeting' && control.status === 'Done') ||
            (control.control_type === 'Document Submission' && control.status === 'Completed');

        let statusHtml = '';
        if (canEdit && !isLocked) {
            statusHtml = `
                <select onchange="updateSpecialControl(${control.id}, this.value)" style="padding: 8px; width: 100%;">
                    ${statusOptions.map(opt =>
                `<option value="${opt}" ${control.status === opt ? 'selected' : ''}>${opt}</option>`
            ).join('')}
                </select>
            `;
        } else {
            statusHtml = `<span style="font-weight: 600;">${control.status}</span>`;
        }

        // Remarks always shown as text; edit button only when editable
        let remarksHtml = '';
        if (canEdit && !isLocked) {
            remarksHtml = `
                <button class="btn-secondary" onclick="openSpecialControlRemarks(${control.id}, '${control.control_type}', '${(control.remarks || '').replace(/'/g, "\\'")}')">
                    ${control.remarks ? '📝 View/Edit' : '➕ Add'} Remarks
                </button>
                ${control.remarks ? `<div style="font-size:12px;color:#555;margin-top:4px;">${control.remarks}</div>` : ''}
            `;
        } else {
            remarksHtml = `<span style="font-size:13px;color:#555;">${control.remarks || '—'}</span>`;
        }

        let lastUpdated = '—';
        if (control.updated_by && control.updated_date) {
            const date = new Date(control.updated_date);
            lastUpdated = `${control.updated_by}<br><small>${date.toLocaleDateString()}</small>`;
        }

        row.innerHTML = `
            <td><strong>${control.control_type}</strong></td>
            <td>${statusHtml}</td>
            <td>${remarksHtml}</td>
            <td>${lastUpdated}</td>
        `;

        tableBody.appendChild(row);
    });
}

async function updateSpecialControl(specialControlId, newStatus) {
    try {
        // Only send 'status' key so backend preserves existing remarks
        await apiRequest(`/special-controls/${specialControlId}`, {
            method: 'PUT',
            body: JSON.stringify({ status: newStatus })
        });
        await loadClient();
        alert('Updated!');
    } catch (error) {
        alert('Error: ' + error.message);
        await loadClient();
    }
}

function openSpecialControlRemarks(specialControlId, controlType, currentRemarks) {
    currentSpecialControlId = specialControlId;
    document.getElementById('specialControlModalTitle').textContent = `${controlType} - Remarks`;
    document.getElementById('specialControlRemarks').value = currentRemarks;
    document.getElementById('specialControlRemarksModal').style.display = 'block';
}

function closeSpecialControlRemarksModal() {
    document.getElementById('specialControlRemarksModal').style.display = 'none';
    currentSpecialControlId = null;
}

async function saveSpecialControlRemarks(e) {
    e.preventDefault();
    const remarks = document.getElementById('specialControlRemarks').value;

    try {
        await apiRequest(`/special-controls/${currentSpecialControlId}`, {
            method: 'PUT',
            body: JSON.stringify({ remarks: remarks })
        });
        await loadClient();
        closeSpecialControlRemarksModal();
        alert('Remarks saved!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

function openAdditionalPurchaseModal() {
    document.getElementById('additionalPurchaseForm').reset();
    // Clear auto-fill fields on open
    document.getElementById('purchaseTypeDisplay').value = '';
    document.getElementById('purchaseBuyingPrice').value = '';
    document.getElementById('purchaseSellingPrice').value = '';
    document.getElementById('additionalPurchaseModal').style.display = 'block';
}

function onPurchaseServiceChange() {
    const select = document.getElementById('purchaseService');
    const option = select.options[select.selectedIndex];
    if (!option || !option.value) {
        document.getElementById('purchaseTypeDisplay').value = '';
        document.getElementById('purchaseBuyingPrice').value = '';
        document.getElementById('purchaseSellingPrice').value = '';
        return;
    }
    document.getElementById('purchaseTypeDisplay').value = option.dataset.type || '';
    document.getElementById('purchaseBuyingPrice').value = option.dataset.ourPrice || '';
    document.getElementById('purchaseSellingPrice').value = option.dataset.sellingPrice || '';
}

function closeAdditionalPurchaseModal() {
    document.getElementById('additionalPurchaseModal').style.display = 'none';
}

async function saveAdditionalPurchase(e) {
    e.preventDefault();

    let invoiceFilename = null;
    const fileInput = document.getElementById('invoiceFile');

    if (fileInput.files.length > 0) {
        const formData = new FormData();
        formData.append('file', fileInput.files[0]);

        try {
            const uploadResult = await fetch('/api/upload-invoice', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer ' + localStorage.getItem('authToken')
                },
                body: formData
            });
            const uploadData = await uploadResult.json();
            if (!uploadData.success) throw new Error('Upload failed');
            invoiceFilename = uploadData.filename;
        } catch (error) {
            alert('Error uploading file: ' + error.message);
            return;
        }
    }

    // Service name from the dropdown selected option text
    const serviceSelect = document.getElementById('purchaseService');
    const serviceOption = serviceSelect.options[serviceSelect.selectedIndex];
    const serviceName = serviceOption ? serviceOption.dataset.service : '';
    const serviceType = serviceOption ? serviceOption.dataset.type : '';

    const purchaseData = {
        controlNo: 'PURCHASE-' + Date.now(),
        controlName: serviceName,   // Service goes into control_name
        serviceType: serviceType,   // Type goes into assigned_to
        buyingPrice: document.getElementById('purchaseBuyingPrice').value,
        sellingPrice: document.getElementById('purchaseSellingPrice').value,
        invoiceFile: invoiceFilename,
        remarks: document.getElementById('purchaseRemarks').value
    };

    try {
        await apiRequest(`/clients/${clientId}/controls`, {
            method: 'POST',
            body: JSON.stringify(purchaseData)
        });
        await loadClient();
        closeAdditionalPurchaseModal();
        alert('Purchase added!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

async function deleteAdditionalPurchase(purchaseId) {
    if (!confirm('Delete this purchase?')) return;

    try {
        await apiRequest(`/controls/${purchaseId}`, { method: 'DELETE' });
        await loadClient();
        alert('Deleted!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

function editLocation() {
    document.getElementById('locationText').value = client.location || '';
    document.getElementById('editLocationModal').style.display = 'block';
}

function closeEditLocationModal() {
    document.getElementById('editLocationModal').style.display = 'none';
}

async function saveLocation(e) {
    e.preventDefault();
    const location = document.getElementById('locationText').value;

    try {
        await apiRequest(`/clients/${clientId}`, {
            method: 'PUT',
            body: JSON.stringify({
                clientName: client.client_name,
                vendor: client.vendor,
                location: location,
                quickNotes: client.quick_notes,
                evidenceFolder: client.evidence_folder,
                reportsFolder: client.reports_folder,
                expiryDate: client.expiry_date
            })
        });
        await loadClient();
        closeEditLocationModal();
        alert('Location updated!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

function editQuickNotes() {
    document.getElementById('quickNotesText').value = client.quick_notes || '';
    document.getElementById('editQuickNotesModal').style.display = 'block';
}

function closeEditQuickNotesModal() {
    document.getElementById('editQuickNotesModal').style.display = 'none';
}

async function saveQuickNotes(e) {
    e.preventDefault();
    const quickNotes = document.getElementById('quickNotesText').value;

    try {
        await apiRequest(`/clients/${clientId}`, {
            method: 'PUT',
            body: JSON.stringify({
                clientName: client.client_name,
                vendor: client.vendor,
                location: client.location,
                quickNotes: quickNotes,
                evidenceFolder: client.evidence_folder,
                reportsFolder: client.reports_folder,
                expiryDate: client.expiry_date
            })
        });
        await loadClient();
        closeEditQuickNotesModal();
        alert('Quick Notes updated!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

function editFolderLinks() {
    document.getElementById('evidenceFolderText').value = client.evidence_folder || '';
    document.getElementById('reportsFolderText').value = client.reports_folder || '';
    document.getElementById('editFolderLinksModal').style.display = 'block';
}

function closeEditFolderLinksModal() {
    document.getElementById('editFolderLinksModal').style.display = 'none';
}

async function saveFolderLinks(e) {
    e.preventDefault();
    const evidenceFolder = document.getElementById('evidenceFolderText').value;
    const reportsFolder = document.getElementById('reportsFolderText').value;

    try {
        await apiRequest(`/clients/${clientId}`, {
            method: 'PUT',
            body: JSON.stringify({
                clientName: client.client_name,
                vendor: client.vendor,
                location: client.location,
                quickNotes: client.quick_notes,
                evidenceFolder: evidenceFolder,
                reportsFolder: reportsFolder,
                expiryDate: client.expiry_date
            })
        });
        await loadClient();
        closeEditFolderLinksModal();
        alert('Folder links updated!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

function filterPendingWorks() {
    displayControls(client.controls || [], false);
    document.getElementById('pendingLink').style.display = 'none';
    document.getElementById('showAllLink').style.display = 'inline';
}

function showAllWorks() {
    displayControls(client.controls || [], true);
    document.getElementById('pendingLink').style.display = 'inline';
    document.getElementById('showAllLink').style.display = 'none';
}

function displayPocSection(clientData) {
    const pocSection = document.getElementById('pocSection');
    const currentUser = getCurrentUser();
    pocSection.innerHTML = '';

    if (!clientData.poc || clientData.poc.length === 0) {
        pocSection.innerHTML = '<p class="poc-empty">No POC</p>';
        return;
    }

    const isProjectClosed = clientData.is_finished && !clientData.can_resubmit;
    const canEdit = !isProjectClosed;
    const canDelete = currentUser.role === 'admin' && !isProjectClosed;

    clientData.poc.forEach((contact, index) => {
        const pocCard = document.createElement('div');
        pocCard.className = 'poc-card';
        pocCard.innerHTML = `
            <div class="poc-card-header">
                <div class="poc-title">POC ${index + 1}</div>
                <div class="poc-card-actions">
                    ${canEdit ? `<button class="btn-poc-edit" onclick="editPoc(${contact.id})">Edit</button>` : ''}
                    ${canDelete ? `<button class="btn-poc-delete" onclick="deletePoc(${contact.id})">Delete</button>` : ''}
                </div>
            </div>
            <div class="poc-field"><strong>Name:</strong> ${contact.name}</div>
            <div class="poc-field"><strong>Phone:</strong> ${contact.number}</div>
            ${contact.email ? `<div class="poc-field"><strong>Email:</strong> ${contact.email}</div>` : ''}
            ${contact.designation ? `<div class="poc-field"><strong>Designation:</strong> ${contact.designation}</div>` : ''}
        `;
        pocSection.appendChild(pocCard);
    });
}

function openAddPocModal() {
    editingPocIndex = null;
    document.getElementById('pocModalTitle').textContent = 'Add POC';
    document.getElementById('pocForm').reset();
    document.getElementById('pocModal').style.display = 'block';
}

function closePocModal() {
    document.getElementById('pocModal').style.display = 'none';
    editingPocIndex = null;
}

async function editPoc(pocId) {
    const poc = client.poc.find(p => p.id === pocId);
    editingPocIndex = pocId;

    document.getElementById('pocModalTitle').textContent = 'Edit POC';
    document.getElementById('pocName').value = poc.name || '';
    document.getElementById('pocNumber').value = poc.number || '';
    document.getElementById('pocEmail').value = poc.email || '';
    document.getElementById('pocDesignation').value = poc.designation || '';
    document.getElementById('pocModal').style.display = 'block';
}

async function savePoc(e) {
    e.preventDefault();

    const pocData = {
        name: document.getElementById('pocName').value.trim(),
        number: document.getElementById('pocNumber').value.trim(),
        email: document.getElementById('pocEmail').value.trim(),
        designation: document.getElementById('pocDesignation').value.trim()
    };

    try {
        if (editingPocIndex) {
            await apiRequest(`/poc/${editingPocIndex}`, {
                method: 'PUT',
                body: JSON.stringify(pocData)
            });
        } else {
            await apiRequest(`/clients/${clientId}/poc`, {
                method: 'POST',
                body: JSON.stringify(pocData)
            });
        }

        await loadClient();
        closePocModal();
        alert('POC saved!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

async function deletePoc(pocId) {
    if (!confirm('Delete POC?')) return;

    try {
        await apiRequest(`/poc/${pocId}`, { method: 'DELETE' });
        await loadClient();
        alert('POC deleted!');
    } catch (error) {
        alert('Error: ' + error.message);
    }
}

function displayEditHistory(client) {
    const historyContainer = document.getElementById('editHistoryContainer');
    const history = client.editHistory || [];

    if (history.length === 0) {
        historyContainer.innerHTML = '<p>No history</p>';
        return;
    }

    historyContainer.innerHTML = '';
    const sortedHistory = [...history].reverse();

    sortedHistory.forEach(entry => {
        const historyItem = document.createElement('div');
        historyItem.className = 'history-item';
        const date = new Date(entry.timestamp);
        historyItem.innerHTML = `
            <div class="history-user">${entry.user_name} (${entry.user_id})</div>
            <div>${entry.action}</div>
            <div class="history-time">${date.toLocaleString()}</div>
        `;
        historyContainer.appendChild(historyItem);
    });
}

function getStatusColor(status) {
    if (status === 'Completed') return '#28a745';
    if (status === 'In Progress') return '#ffc107';
    if (status === 'Pending' || status === 'Not Started') return '#dc3545';
    if (status === 'Resubmitted') return '#17a2b8';
    return '#333';
}

function formatDate(dateString) {
    if (!dateString) return '—';
    return new Date(dateString).toLocaleDateString();
}

let checklistItems = [];

async function openChecklist() {
    document.getElementById('checklistModal').style.display = 'block';
    await loadChecklist();
}

function closeChecklist() {
    document.getElementById('checklistModal').style.display = 'none';
}

async function loadChecklist() {
    try {
        const data = await apiRequest(`/clients/${clientId}/checklist`);
        checklistItems = data;
        displayChecklist(checklistItems);
    } catch (error) {
        console.error('Error loading checklist:', error);
    }
}

function displayChecklist(items) {
    const contentDiv = document.getElementById('checklistContent');
    contentDiv.innerHTML = '';

    const totalItems = items.length;
    const checkedItems = items.filter(i => i.is_checked).length;
    const progressPercent = totalItems > 0 ? Math.round((checkedItems / totalItems) * 100) : 0;

    document.getElementById('checklistProgress').textContent = `${progressPercent}%`;
    document.getElementById('progressBar').style.width = `${progressPercent}%`;
    document.getElementById('checkedCount').textContent = checkedItems;
    document.getElementById('totalCount').textContent = totalItems;

    const lastItem = items.filter(i => i.checked_date).sort((a, b) =>
        new Date(b.checked_date) - new Date(a.checked_date)
    )[0];

    if (lastItem) {
        document.getElementById('lastUpdated').textContent = `Last updated: ${new Date(lastItem.checked_date).toLocaleDateString()}`;
    }

    items.forEach(item => {
        const itemDiv = document.createElement('div');
        itemDiv.className = `checklist-item ${item.is_checked ? 'checked' : ''}`;
        itemDiv.style.borderBottom = '1px solid #e9ecef';
        itemDiv.style.padding = '20px';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = item.is_checked;
        checkbox.id = `check-${item.id}`;
        checkbox.addEventListener('change', () => toggleChecklistItem(item.id, checkbox.checked));

        const label = document.createElement('label');
        label.htmlFor = `check-${item.id}`;
        label.style.cursor = 'pointer';
        label.innerHTML = `
            <div style="font-weight: 600; font-size: 16px; color: #333; margin-bottom: 5px;">${item.section}</div>
            <div style="color: #666; font-size: 14px;">${item.item_name}</div>
            ${item.checked_by ? `<div style="margin-top: 8px; font-size: 12px; color: #6c757d;">✓ Checked by ${item.checked_by} on ${formatDate(item.checked_date)}</div>` : ''}
        `;

        itemDiv.appendChild(checkbox);
        itemDiv.appendChild(label);
        contentDiv.appendChild(itemDiv);
    });
}

async function toggleChecklistItem(itemId, isChecked) {
    if (client.is_finished && !client.can_resubmit) {
        alert('Cannot modify. Project closed.');
        await loadChecklist();
        return;
    }

    try {
        await apiRequest(`/checklist/${itemId}`, {
            method: 'PUT',
            body: JSON.stringify({ isChecked: isChecked ? 1 : 0 })
        });
        await loadChecklist();
    } catch (error) {
        alert('Error: ' + error.message);
        await loadChecklist();
    }
}

window.startProject = startProject;
window.submitProject = submitProject;
window.restartProject = restartProject;
window.updateControlStatus = updateControlStatus;
window.openRemarksModal = openRemarksModal;
window.closeRemarksModal = closeRemarksModal;
window.saveRemarks = saveRemarks;
window.deleteAdditionalPurchase = deleteAdditionalPurchase;
window.editPoc = editPoc;
window.deletePoc = deletePoc;
window.closePocModal = closePocModal;
window.openAdditionalPurchaseModal = openAdditionalPurchaseModal;
window.closeAdditionalPurchaseModal = closeAdditionalPurchaseModal;
window.updateSpecialControl = updateSpecialControl;
window.openSpecialControlRemarks = openSpecialControlRemarks;
window.closeSpecialControlRemarksModal = closeSpecialControlRemarksModal;
window.saveSpecialControlRemarks = saveSpecialControlRemarks;
window.editLocation = editLocation;
window.closeEditLocationModal = closeEditLocationModal;
window.saveLocation = saveLocation;
window.editQuickNotes = editQuickNotes;
window.closeEditQuickNotesModal = closeEditQuickNotesModal;
window.saveQuickNotes = saveQuickNotes;
window.editFolderLinks = editFolderLinks;
window.closeEditFolderLinksModal = closeEditFolderLinksModal;
window.saveFolderLinks = saveFolderLinks;
window.openChecklist = openChecklist;
window.closeChecklist = closeChecklist;
window.onPurchaseServiceChange = onPurchaseServiceChange;