(() => {
    'use strict';

    // =========================================================================
    // 1. Resolução Dinâmica da URL da API (Local vs Cloudflare Pages + Render)
    // =========================================================================
    const RENDER_API_URL = 'https://pet-clinic-api-ftvk.onrender.com';
    const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? window.location.origin
        : RENDER_API_URL;

    const REQUEST_TIMEOUT_MS = 70000; // 70 segundos para suportar cold start
    const COLD_START_BANNER_DELAY_MS = 2500;
    const TOKEN_KEY = 'pet_clinic_jwt_token';

    // Estado da aplicação
    const state = {
        token: localStorage.getItem(TOKEN_KEY) || null,
        username: null,
        role: 'USER',
        pets: [],
        owners: []
    };

    // Elementos DOM
    const el = {
        coldStartBanner: document.getElementById('cold-start-banner'),
        toastContainer: document.getElementById('toast-container'),
        authView: document.getElementById('auth-view'),
        appView: document.getElementById('app-view'),
        tabLogin: document.getElementById('tab-login'),
        tabRegister: document.getElementById('tab-register'),
        loginForm: document.getElementById('login-form'),
        registerForm: document.getElementById('register-form'),
        authAlert: document.getElementById('auth-alert'),
        loginSubmitBtn: document.getElementById('login-submit-btn'),
        registerSubmitBtn: document.getElementById('register-submit-btn'),
        logoutBtn: document.getElementById('logout-btn'),
        currentUsername: document.getElementById('current-username'),
        currentRoleBadge: document.getElementById('current-role-badge'),
        navBtns: document.querySelectorAll('.nav-btn'),
        tabPanels: document.querySelectorAll('.tab-panel'),
        dashRefreshBtn: document.getElementById('dash-refresh-btn'),
        statTotalPets: document.getElementById('stat-total-pets'),
        statTotalOwners: document.getElementById('stat-total-owners'),
        statAvgAge: document.getElementById('stat-avg-age'),
        statRole: document.getElementById('stat-role'),
        dashPetsBody: document.getElementById('dash-pets-body'),
        dashOwnersBody: document.getElementById('dash-owners-body'),
        petSearch: document.getElementById('pet-search'),
        ownerSearch: document.getElementById('owner-search'),
        petsTableBody: document.getElementById('pets-table-body'),
        ownersTableBody: document.getElementById('owners-table-body'),
        newPetBtn: document.getElementById('new-pet-btn'),
        newOwnerBtn: document.getElementById('new-owner-btn'),
        petModal: document.getElementById('pet-modal'),
        petModalTitle: document.getElementById('pet-modal-title'),
        petForm: document.getElementById('pet-form'),
        petId: document.getElementById('pet-id'),
        petName: document.getElementById('pet-name'),
        petSpecies: document.getElementById('pet-species'),
        petBreed: document.getElementById('pet-breed'),
        petAge: document.getElementById('pet-age'),
        petOwnerGroup: document.getElementById('pet-owner-group'),
        petOwnerId: document.getElementById('pet-owner-id'),
        petSaveBtn: document.getElementById('pet-save-btn'),
        ownerModal: document.getElementById('owner-modal'),
        ownerModalTitle: document.getElementById('owner-modal-title'),
        ownerForm: document.getElementById('owner-form'),
        ownerId: document.getElementById('owner-id'),
        ownerName: document.getElementById('owner-name'),
        ownerEmail: document.getElementById('owner-email'),
        ownerPhone: document.getElementById('owner-phone'),
        ownerSaveBtn: document.getElementById('owner-save-btn')
    };

    // =========================================================================
    // 2. Cold Start UX & Cliente HTTP (AbortController 70s + Tratamento 401)
    // =========================================================================
    function showColdStartBanner() {
        el.coldStartBanner.classList.remove('hidden');
    }

    function hideColdStartBanner() {
        el.coldStartBanner.classList.add('hidden');
    }

    async function pingServerOnStartup() {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        const bannerTimerId = setTimeout(() => {
            showColdStartBanner();
        }, COLD_START_BANNER_DELAY_MS);

        try {
            const response = await fetch(`${API_BASE}/health`, {
                method: 'GET',
                signal: controller.signal
            });
            if (response && response.status > 0) {
                clearTimeout(bannerTimerId);
                hideColdStartBanner();
            }
        } catch (_err) {
            // Silencioso no ping inicial; banner é ocultado no finally
        } finally {
            clearTimeout(timeoutId);
            clearTimeout(bannerTimerId);
            hideColdStartBanner();
        }
    }

    function handleUnauthorized() {
        localStorage.removeItem(TOKEN_KEY);
        state.token = null;
        state.username = null;
        state.role = 'USER';
        state.pets = [];
        state.owners = [];
        closeAllModals();
        showAuthView();
        showAuthAlert('Sua sessão expirou ou é inválida. Faça login novamente.', 'error');
    }

    async function apiRequest(path, options = {}) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        };

        if (state.token) {
            headers['Authorization'] = `Bearer ${state.token}`;
        }

        try {
            const response = await fetch(`${API_BASE}${path}`, {
                ...options,
                headers,
                signal: controller.signal
            });

            if (response.status === 401) {
                handleUnauthorized();
                throw new Error('Não autorizado (401).');
            }

            if (response.status === 204) {
                return null;
            }

            const rawText = await response.text();
            let data = null;
            if (rawText) {
                try {
                    data = JSON.parse(rawText);
                } catch (_e) {
                    data = rawText;
                }
            }

            if (!response.ok) {
                const msg = (data && typeof data === 'object' && data.message)
                    ? data.message
                    : (typeof data === 'string' && data.trim())
                        ? data
                        : `Erro na requisição (${response.status}).`;
                throw new Error(msg);
            }

            return data;
        } catch (err) {
            if (err.name === 'AbortError') {
                throw new Error('Tempo limite excedido (70s). Verifique sua conexão e tente novamente.');
            }
            throw err;
        } finally {
            clearTimeout(timeoutId);
        }
    }

    // =========================================================================
    // 3. JWT & Sessão
    // =========================================================================
    function parseJwt(token) {
        try {
            const base64Url = token.split('.')[1];
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
            const jsonPayload = decodeURIComponent(
                atob(base64)
                    .split('')
                    .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
                    .join('')
            );
            return JSON.parse(jsonPayload);
        } catch (_e) {
            return null;
        }
    }

    function extractRoleFromPayload(payload, username) {
        if (!payload) return 'USER';

        const rawRole = payload.role || payload.roles || payload.authorities;
        if (typeof rawRole === 'string') {
            return rawRole.toUpperCase().includes('ADMIN') ? 'ADMIN' : 'USER';
        }
        if (Array.isArray(rawRole)) {
            const hasAdmin = rawRole.some(r => String(r).toUpperCase().includes('ADMIN'));
            return hasAdmin ? 'ADMIN' : 'USER';
        }

        // Fallback quando o token traz apenas 'sub'
        if (username && (username.toLowerCase() === 'admin' || username.toLowerCase().startsWith('admin@'))) {
            return 'ADMIN';
        }
        return 'USER';
    }

    function syncSessionFromToken() {
        if (!state.token) return false;
        const payload = parseJwt(state.token);
        if (!payload) {
            localStorage.removeItem(TOKEN_KEY);
            state.token = null;
            return false;
        }
        if (payload.exp && Date.now() >= payload.exp * 1000) {
            localStorage.removeItem(TOKEN_KEY);
            state.token = null;
            return false;
        }
        state.username = payload.sub || 'usuário';
        state.role = extractRoleFromPayload(payload, state.username);
        return true;
    }

    function isAdmin() {
        return state.role === 'ADMIN';
    }

    // =========================================================================
    // 4. UI Helpers (Views, Tabs, Toasts, Modals)
    // =========================================================================
    function showToast(message, type = 'success') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        el.toastContainer.appendChild(toast);
        setTimeout(() => {
            toast.remove();
        }, 4000);
    }

    function showAuthAlert(message, type = 'error') {
        el.authAlert.textContent = message;
        el.authAlert.className = `alert ${type}`;
        el.authAlert.classList.remove('hidden');
    }

    function clearAuthAlert() {
        el.authAlert.classList.add('hidden');
        el.authAlert.textContent = '';
    }

    function showAuthView() {
        el.appView.classList.add('hidden');
        el.authView.classList.remove('hidden');
        el.loginForm.reset();
        el.registerForm.reset();
        clearAuthAlert();
    }

    function showAppView() {
        el.authView.classList.add('hidden');
        el.appView.classList.remove('hidden');
        el.currentUsername.textContent = state.username || 'usuário';
        el.currentRoleBadge.textContent = state.role;
        el.currentRoleBadge.className = `role-badge ${isAdmin() ? 'role-admin' : 'role-user'}`;
        el.statRole.textContent = state.role;
        switchAppTab('dashboard');
        loadAllData();
    }

    function switchAuthTab(mode) {
        clearAuthAlert();
        const isLogin = mode === 'login';
        el.tabLogin.classList.toggle('active', isLogin);
        el.tabRegister.classList.toggle('active', !isLogin);
        el.tabLogin.setAttribute('aria-selected', String(isLogin));
        el.tabRegister.setAttribute('aria-selected', String(!isLogin));
        el.loginForm.classList.toggle('hidden', !isLogin);
        el.registerForm.classList.toggle('hidden', isLogin);
    }

    function switchAppTab(tabName) {
        el.navBtns.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tabName);
        });
        el.tabPanels.forEach(panel => {
            const active = panel.id === `tab-${tabName}`;
            panel.classList.toggle('active', active);
            panel.classList.toggle('hidden', !active);
        });
    }

    function openModal(modal) {
        modal.classList.remove('hidden');
    }

    function closeModal(modalId) {
        document.getElementById(modalId).classList.add('hidden');
    }

    function closeAllModals() {
        closeModal('pet-modal');
        closeModal('owner-modal');
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // =========================================================================
    // 5. Autenticação (Login e Cadastro)
    // =========================================================================
    async function handleLoginSubmit(event) {
        event.preventDefault();
        clearAuthAlert();

        const username = document.getElementById('login-username').value.trim();
        const password = document.getElementById('login-password').value;

        if (!username || !password) {
            showAuthAlert('Informe usuário e senha.', 'error');
            return;
        }

        el.loginSubmitBtn.disabled = true;
        el.loginSubmitBtn.textContent = 'Entrando...';

        try {
            const data = await apiRequest('/auth/login', {
                method: 'POST',
                body: JSON.stringify({ username, password })
            });

            if (!data || !data.token) {
                throw new Error('Token JWT não recebido do servidor.');
            }

            state.token = data.token;
            localStorage.setItem(TOKEN_KEY, data.token);
            syncSessionFromToken();
            showAppView();
            showToast('Login realizado com sucesso!');
        } catch (err) {
            showAuthAlert(err.message || 'Credenciais inválidas.', 'error');
        } finally {
            el.loginSubmitBtn.disabled = false;
            el.loginSubmitBtn.textContent = 'Entrar na Clínica';
        }
    }

    async function handleRegisterSubmit(event) {
        event.preventDefault();
        clearAuthAlert();

        const username = document.getElementById('register-username').value.trim();
        const email = document.getElementById('register-email').value.trim();
        const password = document.getElementById('register-password').value;

        if (!username || !email || !password) {
            showAuthAlert('Preencha todos os campos do cadastro.', 'error');
            return;
        }

        el.registerSubmitBtn.disabled = true;
        el.registerSubmitBtn.textContent = 'Cadastrando...';

        try {
            await apiRequest('/auth/register', {
                method: 'POST',
                body: JSON.stringify({ username, email, password })
            });

            switchAuthTab('login');
            document.getElementById('login-username').value = username;
            showAuthAlert('Cadastro realizado! Faça login para continuar.', 'success');
        } catch (err) {
            showAuthAlert(err.message || 'Não foi possível concluir o cadastro.', 'error');
        } finally {
            el.registerSubmitBtn.disabled = false;
            el.registerSubmitBtn.textContent = 'Criar Conta';
        }
    }

    // =========================================================================
    // 6. Carregamento de Dados e Renderização (Dashboard, Pets, Owners)
    // =========================================================================
    async function loadAllData() {
        try {
            const [pets, owners] = await Promise.all([
                apiRequest('/pets', { method: 'GET' }),
                apiRequest('/owners', { method: 'GET' })
            ]);
            state.pets = Array.isArray(pets) ? pets : [];
            state.owners = Array.isArray(owners) ? owners : [];
            renderDashboard();
            renderPetsTable();
            renderOwnersTable();
        } catch (err) {
            if (state.token) {
                showToast(err.message || 'Erro ao carregar dados.', 'error');
            }
        }
    }

    function renderDashboard() {
        el.statTotalPets.textContent = String(state.pets.length);
        el.statTotalOwners.textContent = String(state.owners.length);

        if (state.pets.length > 0) {
            const totalAge = state.pets.reduce((sum, p) => sum + (Number(p.age) || 0), 0);
            const avg = (totalAge / state.pets.length).toFixed(1);
            el.statAvgAge.textContent = `${avg} anos`;
        } else {
            el.statAvgAge.textContent = '0 anos';
        }

        const recentPets = state.pets.slice(0, 5);
        el.dashPetsBody.innerHTML = recentPets.length === 0
            ? '<tr><td colspan="4" class="empty-cell">Nenhum animal cadastrado.</td></tr>'
            : recentPets.map(pet => `
                <tr>
                    <td>${escapeHtml(pet.name)}</td>
                    <td>${escapeHtml(pet.species)}</td>
                    <td>${escapeHtml(pet.age)} anos</td>
                    <td>${escapeHtml(pet.ownerName || '-')}</td>
                </tr>
            `).join('');

        const recentOwners = state.owners.slice(0, 5);
        el.dashOwnersBody.innerHTML = recentOwners.length === 0
            ? '<tr><td colspan="3" class="empty-cell">Nenhum tutor cadastrado.</td></tr>'
            : recentOwners.map(owner => `
                <tr>
                    <td>${escapeHtml(owner.name)}</td>
                    <td>${escapeHtml(owner.email)}</td>
                    <td>${escapeHtml(owner.phone)}</td>
                </tr>
            `).join('');
    }

    function renderPetsTable() {
        const term = el.petSearch.value.trim().toLowerCase();
        const filtered = state.pets.filter(p =>
            !term ||
            (p.name && p.name.toLowerCase().includes(term)) ||
            (p.species && p.species.toLowerCase().includes(term)) ||
            (p.breed && p.breed.toLowerCase().includes(term)) ||
            (p.ownerName && p.ownerName.toLowerCase().includes(term))
        );

        if (filtered.length === 0) {
            el.petsTableBody.innerHTML = '<tr><td colspan="7" class="empty-cell">Nenhum animal encontrado.</td></tr>';
            return;
        }

        el.petsTableBody.innerHTML = filtered.map(pet => `
            <tr>
                <td>#${escapeHtml(pet.id)}</td>
                <td><strong>${escapeHtml(pet.name)}</strong></td>
                <td>${escapeHtml(pet.species)}</td>
                <td>${escapeHtml(pet.breed || '-')}</td>
                <td>${escapeHtml(pet.age)} anos</td>
                <td>${escapeHtml(pet.ownerName || '-')}</td>
                <td class="actions-col">
                    <div class="row-actions">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-pet="${pet.id}">Editar</button>
                        ${isAdmin() ? `<button type="button" class="btn btn-danger btn-sm" data-delete-pet="${pet.id}">Excluir</button>` : ''}
                    </div>
                </td>
            </tr>
        `).join('');
    }

    function renderOwnersTable() {
        const term = el.ownerSearch.value.trim().toLowerCase();
        const filtered = state.owners.filter(o =>
            !term ||
            (o.name && o.name.toLowerCase().includes(term)) ||
            (o.email && o.email.toLowerCase().includes(term)) ||
            (o.phone && o.phone.toLowerCase().includes(term))
        );

        if (filtered.length === 0) {
            el.ownersTableBody.innerHTML = '<tr><td colspan="5" class="empty-cell">Nenhum tutor encontrado.</td></tr>';
            return;
        }

        el.ownersTableBody.innerHTML = filtered.map(owner => `
            <tr>
                <td>#${escapeHtml(owner.id)}</td>
                <td><strong>${escapeHtml(owner.name)}</strong></td>
                <td>${escapeHtml(owner.email)}</td>
                <td>${escapeHtml(owner.phone)}</td>
                <td class="actions-col">
                    <div class="row-actions">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-owner="${owner.id}">Editar</button>
                        ${isAdmin() ? `<button type="button" class="btn btn-danger btn-sm" data-delete-owner="${owner.id}">Excluir</button>` : ''}
                    </div>
                </td>
            </tr>
        `).join('');
    }

    // =========================================================================
    // 7. CRUD Pets
    // =========================================================================
    function populateOwnerSelect() {
        const options = ['<option value="">Selecione um tutor...</option>'];
        state.owners.forEach(owner => {
            options.push(`<option value="${escapeHtml(owner.id)}">${escapeHtml(owner.name)} (${escapeHtml(owner.email)})</option>`);
        });
        el.petOwnerId.innerHTML = options.join('');
    }

    function openCreatePetModal() {
        populateOwnerSelect();
        el.petModalTitle.textContent = 'Novo Animal';
        el.petForm.reset();
        el.petId.value = '';
        el.petOwnerGroup.classList.remove('hidden');
        el.petOwnerId.required = true;
        openModal(el.petModal);
    }

    function openEditPetModal(id) {
        const pet = state.pets.find(p => String(p.id) === String(id));
        if (!pet) return;
        el.petModalTitle.textContent = `Editar Animal #${pet.id}`;
        el.petId.value = pet.id;
        el.petName.value = pet.name || '';
        el.petSpecies.value = pet.species || '';
        el.petBreed.value = pet.breed || '';
        el.petAge.value = pet.age ?? 0;
        // PetUpdateDTO não altera ownerId
        el.petOwnerGroup.classList.add('hidden');
        el.petOwnerId.required = false;
        openModal(el.petModal);
    }

    async function handlePetFormSubmit(event) {
        event.preventDefault();
        const id = el.petId.value;
        const name = el.petName.value.trim();
        const species = el.petSpecies.value.trim();
        const breed = el.petBreed.value.trim();
        const age = Number(el.petAge.value);

        el.petSaveBtn.disabled = true;
        el.petSaveBtn.textContent = 'Salvando...';

        try {
            if (id) {
                await apiRequest(`/pets/${id}`, {
                    method: 'PUT',
                    body: JSON.stringify({ id: Number(id), name, species, breed, age })
                });
                showToast('Animal atualizado com sucesso!');
            } else {
                const ownerId = Number(el.petOwnerId.value);
                if (!ownerId) {
                    throw new Error('Selecione um tutor para o animal.');
                }
                await apiRequest('/pets', {
                    method: 'POST',
                    body: JSON.stringify({ name, species, breed, age, ownerId })
                });
                showToast('Animal cadastrado com sucesso!');
            }
            closeModal('pet-modal');
            await loadAllData();
        } catch (err) {
            showToast(err.message || 'Erro ao salvar animal.', 'error');
        } finally {
            el.petSaveBtn.disabled = false;
            el.petSaveBtn.textContent = 'Salvar';
        }
    }

    async function deletePet(id) {
        if (!isAdmin()) {
            showToast('Apenas administradores podem excluir animais.', 'error');
            return;
        }
        if (!confirm(`Deseja realmente excluir o animal #${id}?`)) return;

        try {
            await apiRequest(`/pets/${id}`, { method: 'DELETE' });
            showToast('Animal excluído com sucesso!');
            await loadAllData();
        } catch (err) {
            showToast(err.message || 'Erro ao excluir animal.', 'error');
        }
    }

    // =========================================================================
    // 8. CRUD Tutores (Owners)
    // =========================================================================
    function openCreateOwnerModal() {
        el.ownerModalTitle.textContent = 'Novo Tutor';
        el.ownerForm.reset();
        el.ownerId.value = '';
        openModal(el.ownerModal);
    }

    function openEditOwnerModal(id) {
        const owner = state.owners.find(o => String(o.id) === String(id));
        if (!owner) return;
        el.ownerModalTitle.textContent = `Editar Tutor #${owner.id}`;
        el.ownerId.value = owner.id;
        el.ownerName.value = owner.name || '';
        el.ownerEmail.value = owner.email || '';
        el.ownerPhone.value = owner.phone || '';
        openModal(el.ownerModal);
    }

    async function handleOwnerFormSubmit(event) {
        event.preventDefault();
        const id = el.ownerId.value;
        const name = el.ownerName.value.trim();
        const email = el.ownerEmail.value.trim();
        const phone = el.ownerPhone.value.trim();

        el.ownerSaveBtn.disabled = true;
        el.ownerSaveBtn.textContent = 'Salvando...';

        try {
            if (id) {
                await apiRequest(`/owners/${id}`, {
                    method: 'PUT',
                    body: JSON.stringify({ id: Number(id), name, email, phone })
                });
                showToast('Tutor atualizado com sucesso!');
            } else {
                await apiRequest('/owners', {
                    method: 'POST',
                    body: JSON.stringify({ name, email, phone })
                });
                showToast('Tutor cadastrado com sucesso!');
            }
            closeModal('owner-modal');
            await loadAllData();
        } catch (err) {
            showToast(err.message || 'Erro ao salvar tutor.', 'error');
        } finally {
            el.ownerSaveBtn.disabled = false;
            el.ownerSaveBtn.textContent = 'Salvar';
        }
    }

    async function deleteOwner(id) {
        if (!isAdmin()) {
            showToast('Apenas administradores podem excluir tutores.', 'error');
            return;
        }
        if (!confirm(`Deseja realmente excluir o tutor #${id}?`)) return;

        try {
            await apiRequest(`/owners/${id}`, { method: 'DELETE' });
            showToast('Tutor excluído com sucesso!');
            await loadAllData();
        } catch (err) {
            showToast(err.message || 'Erro ao excluir tutor.', 'error');
        }
    }

    // =========================================================================
    // 9. Event Listeners & Inicialização
    // =========================================================================
    function bindEvents() {
        el.tabLogin.addEventListener('click', () => switchAuthTab('login'));
        el.tabRegister.addEventListener('click', () => switchAuthTab('register'));
        el.loginForm.addEventListener('submit', handleLoginSubmit);
        el.registerForm.addEventListener('submit', handleRegisterSubmit);

        el.logoutBtn.addEventListener('click', () => {
            localStorage.removeItem(TOKEN_KEY);
            state.token = null;
            state.username = null;
            state.role = 'USER';
            showAuthView();
            showToast('Você saiu da sua conta.');
        });

        el.navBtns.forEach(btn => {
            btn.addEventListener('click', () => switchAppTab(btn.dataset.tab));
        });

        document.querySelectorAll('[data-goto]').forEach(btn => {
            btn.addEventListener('click', () => switchAppTab(btn.dataset.goto));
        });

        el.dashRefreshBtn.addEventListener('click', loadAllData);
        el.petSearch.addEventListener('input', renderPetsTable);
        el.ownerSearch.addEventListener('input', renderOwnersTable);

        el.newPetBtn.addEventListener('click', openCreatePetModal);
        el.newOwnerBtn.addEventListener('click', openCreateOwnerModal);
        el.petForm.addEventListener('submit', handlePetFormSubmit);
        el.ownerForm.addEventListener('submit', handleOwnerFormSubmit);

        document.querySelectorAll('[data-close-modal]').forEach(btn => {
            btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
        });

        el.petsTableBody.addEventListener('click', event => {
            const editBtn = event.target.closest('[data-edit-pet]');
            if (editBtn) {
                openEditPetModal(editBtn.dataset.editPet);
                return;
            }
            const delBtn = event.target.closest('[data-delete-pet]');
            if (delBtn) {
                deletePet(delBtn.dataset.deletePet);
            }
        });

        el.ownersTableBody.addEventListener('click', event => {
            const editBtn = event.target.closest('[data-edit-owner]');
            if (editBtn) {
                openEditOwnerModal(editBtn.dataset.editOwner);
                return;
            }
            const delBtn = event.target.closest('[data-delete-owner]');
            if (delBtn) {
                deleteOwner(delBtn.dataset.deleteOwner);
            }
        });
    }

    function init() {
        bindEvents();
        pingServerOnStartup();

        if (syncSessionFromToken()) {
            showAppView();
        } else {
            showAuthView();
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();

