// ==================== SUPABASE CONFIGURATION ====================
const SUPABASE_URL = 'https://cyekcgabevqltgbtsors.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_kI-jk-xAdKr7OcY0YSRmNg_4siZ375M';

if (!window.supabase || typeof window.supabase.createClient !== 'function') {
  console.error('Supabase CDN failed to load');
} else if (!window.dbInstance) {
  window.dbInstance = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}

const db = window.dbInstance;

let allCustomers = [];
let currentFeedbackCategory = 'instore';
let currentAdminQCategory = 'instore';
let feedbackChartInstance = null;

window.addEventListener('DOMContentLoaded', async () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js');
  }
  await loadAppSettings();

  // Restore session from localStorage to prevent auto-logout on refresh
  const savedUserRole = localStorage.getItem('feedify_user_role');
  if (savedUserRole === 'admin') {
    switchScreen('admin-screen');
    loadAdminDashboard();
  } else if (savedUserRole === 'user') {
    switchScreen('user-dashboard-screen');
  }
});

async function loadAppSettings() {
  try {
    const { data } = await db.from('settings').select('*').limit(1).single();
    if (data) {
      applyTheme(data.primary_color, data.body_color, data.logo_url);
    }
  } catch (err) {}
}

function applyTheme(primary, bodyBg, logoUrl) {
  document.documentElement.style.setProperty('--primary-color', primary || '#4f46e5');
  document.documentElement.style.setProperty('--button-color', primary || '#4f46e5');
  document.documentElement.style.setProperty('--body-bg', bodyBg || '#f3f4f6');

  if (logoUrl) {
    const logos = ['splash-logo', 'form-logo', 'admin-logo', 'dashboard-logo'];
    logos.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.src = logoUrl;
    });

    const favicon = document.getElementById('app-favicon');
    if (favicon) {
      favicon.href = logoUrl;
    }
  }
}

// ==================== AUTHENTICATION ====================
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('login-user').value.trim();
  const pass = document.getElementById('login-pass').value.trim();

  const { data, error } = await db
    .from('profiles')
    .select('*')
    .eq('username', username)
    .eq('password', pass)
    .limit(1);

  if (error || !data || data.length === 0) {
    alert('Invalid User ID or Password!');
    return;
  }

  const user = data[0];

  if (user.status === 'deactive') {
    alert('Your account has been deactivated by admin.');
    return;
  }

  // Save session to localStorage
  localStorage.setItem('feedify_user_role', user.role);

  if (user.role === 'admin') {
    switchScreen('admin-screen');
    loadAdminDashboard();
  } else {
    switchScreen('user-dashboard-screen');
  }
});

function logout() {
  localStorage.removeItem('feedify_user_role');
  switchScreen('splash-screen');
  document.getElementById('login-form').reset();
}

function switchScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
}

// Mobile Sidebar Toggle Functions
function toggleSidebar() {
  const sidebar = document.getElementById('admin-sidebar-menu');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (sidebar && backdrop) {
    sidebar.classList.toggle('open');
    backdrop.classList.toggle('show');
  }
}

// ==================== USER FORM & POPUP ====================
document.getElementById('customer-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('cust-name').value.trim();
  const mobile = document.getElementById('cust-mobile').value.trim();

  const { error } = await db.from('customers').insert([{ name, mobile }]);

  if (error) {
    alert('Error saving record: ' + error.message);
    return;
  }

  showSuccessPopup('Customer record saved successfully!');
  document.getElementById('customer-form').reset();
});

// ==================== POPUP MODAL CONTROLS ====================
function showSuccessPopup(message) {
  const modal = document.getElementById('popup-modal');
  const descText = document.getElementById('popup-desc-text');
  if (descText) descText.innerText = message;
  if (modal) modal.style.display = 'flex';
}

function closePopupAndReset() {
  const modal = document.getElementById('popup-modal');
  if (modal) modal.style.display = 'none';
  switchScreen('user-dashboard-screen');
}

// ==================== FEEDBACK CATEGORY MODAL ====================
function openCategoryModal() {
  document.getElementById('category-modal').style.display = 'flex';
}

function closeCategoryModal() {
  document.getElementById('category-modal').style.display = 'none';
}

function selectFeedbackCategory(category) {
  currentFeedbackCategory = category;
  closeCategoryModal();
  openFeedbackForm();
}

// ==================== STEP-BY-STEP FEEDBACK FLOW ====================
let activeQuestions = [];
let currentQIndex = 0;
let feedbackAnswers = {};

async function openFeedbackForm() {
  switchScreen('feedback-form-screen');
  document.getElementById('feedback-screen-title').innerText = `Customer Feedback (${currentFeedbackCategory.toUpperCase()})`;
  
  document.getElementById('fb-step-details').style.display = 'block';
  document.getElementById('fb-step-questions').style.display = 'none';
  document.getElementById('feedback-submit-section').style.display = 'none';
  
  document.getElementById('fb-cust-name').value = '';
  document.getElementById('fb-cust-mobile').value = '';
  if (document.getElementById('global-feedback-comment')) {
    document.getElementById('global-feedback-comment').value = '';
  }
}

async function proceedToQuestions() {
  const name = document.getElementById('fb-cust-name').value.trim();
  const mobile = document.getElementById('fb-cust-mobile').value.trim();

  if (!name || !mobile) {
    alert('Please enter customer name and mobile number first.');
    return;
  }

  const { data, error } = await db.from('feedback_questions')
    .select('*')
    .eq('category', currentFeedbackCategory)
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  const container = document.getElementById('dynamic-questions-container');
  if (!container) return;
  container.innerHTML = '';

  if (error || !data || data.length === 0) {
    container.innerHTML = `<p style="color: #ef4444; text-align:center;">No active feedback questions available for ${currentFeedbackCategory}.</p>`;
    return;
  }

  activeQuestions = data;
  currentQIndex = 0;
  feedbackAnswers = {};

  document.getElementById('fb-step-details').style.display = 'none';
  document.getElementById('fb-step-questions').style.display = 'block';

  renderCurrentQuestion();
}

function renderCurrentQuestion() {
  const container = document.getElementById('dynamic-questions-container');
  const submitSection = document.getElementById('feedback-submit-section');

  if (currentQIndex < activeQuestions.length) {
    const q = activeQuestions[currentQIndex];
    let optionsHtml = '';
    
    if (q.options) {
      const optList = q.options.split(',').map(o => o.trim());
      
      const emojiMap = {
        'poor': 'https://raw.githubusercontent.com/Tarikul-Islam-Anik/Animated-Fluent-Emojis/master/Emojis/Smilies/Face%20with%20Tongue.png',
        'bad': 'https://raw.githubusercontent.com/Tarikul-Islam-Anik/Animated-Fluent-Emojis/master/Emojis/Smilies/Disappointed%20Face.png',
        'fair': 'https://raw.githubusercontent.com/Tarikul-Islam-Anik/Animated-Fluent-Emojis/master/Emojis/Smilies/Confused%20Face.png',
        'average': 'https://raw.githubusercontent.com/Tarikul-Islam-Anik/Animated-Fluent-Emojis/master/Emojis/Smilies/Neutral%20Face.png',
        'good': 'https://raw.githubusercontent.com/Tarikul-Islam-Anik/Animated-Fluent-Emojis/master/Emojis/Smilies/Relieved%20Face.png',
        'excellent': 'https://raw.githubusercontent.com/Tarikul-Islam-Anik/Animated-Fluent-Emojis/master/Emojis/Smilies/Smiling%20Face%20with%20Heart-Eyes.png'
      };

      optList.forEach(opt => {
        const lowerOpt = opt.toLowerCase();
        let emojiUrl = 'https://raw.githubusercontent.com/Tarikul-Islam-Anik/Animated-Fluent-Emojis/master/Emojis/Smilies/Smiling%20Face%20with%20Smiling%20Eyes.png';
        
        for (let key in emojiMap) {
          if (lowerOpt.includes(key)) {
            emojiUrl = emojiMap[key];
            break;
          }
        }

        optionsHtml += `
          <div class="emoji-card" data-q="${encodeURIComponent(q.question_text)}" data-val="${encodeURIComponent(opt)}" onclick="handleEmojiCardClick(this)">
            <img src="${emojiUrl}" alt="${opt}">
            <span>${opt}</span>
          </div>
        `;
      });
    }

    container.innerHTML = `
      <div style="background: white; padding: 20px; border-radius: 12px; box-shadow: 0 2px 6px rgba(0,0,0,0.08);">
        <div style="font-size: 0.85rem; color: #4f46e5; font-weight: 600; margin-bottom: 5px;">Question ${currentQIndex + 1} of ${activeQuestions.length}</div>
        <label style="font-weight: 600; display:block; margin-bottom: 15px; font-size: 1.1rem; color: #1f2937;">${q.question_text}</label>
        <div class="emoji-options-grid">${optionsHtml}</div>
      </div>
    `;
    if (submitSection) submitSection.style.display = 'none';
  } else {
    container.innerHTML = `
      <div style="background: #ecfdf5; color: #065f46; padding: 15px; border-radius: 8px; text-align: center; font-weight: 600; margin-bottom: 15px;">
        <i class="fa-solid fa-circle-check" style="font-size: 1.5rem; margin-bottom: 5px; display: block;"></i>
        All questions answered! Add comments below and submit.
      </div>
    `;
    if (submitSection) submitSection.style.display = 'block';
  }
}

function handleEmojiCardClick(element) {
  const qText = decodeURIComponent(element.getAttribute('data-q'));
  const answerVal = decodeURIComponent(element.getAttribute('data-val'));

  const parentGrid = element.parentElement;
  parentGrid.querySelectorAll('.emoji-card').forEach(c => c.classList.remove('selected'));
  element.classList.add('selected');
  
  feedbackAnswers[qText] = answerVal;
  
  setTimeout(() => {
    currentQIndex++;
    renderCurrentQuestion();
  }, 350);
}

async function submitFinalFeedback() {
  const name = document.getElementById('fb-cust-name').value.trim();
  const mobile = document.getElementById('fb-cust-mobile').value.trim();
  const globalCommentInput = document.getElementById('global-feedback-comment');
  const globalComment = globalCommentInput ? globalCommentInput.value.trim() : '';
  
  if (Object.keys(feedbackAnswers).length === 0) {
    alert('Please answer the questions first.');
    return;
  }

  let sentiment = 'Good';
  const negativeKeywords = ['bad', 'poor', 'worst', 'average', 'disappointing'];
  for (let val of Object.values(feedbackAnswers)) {
    if (negativeKeywords.some(kw => val.toLowerCase().includes(kw))) {
      sentiment = 'Bad';
      break;
    }
  }

  const { error } = await db.from('customer_feedbacks').insert([{
    customer_name: name,
    customer_mobile: mobile,
    category: currentFeedbackCategory,
    feedback_data: feedbackAnswers,
    comment: globalComment,
    status: 'Pending',
    response_type: sentiment
  }]);

  if (error) {
    alert('Error saving feedback: ' + error.message);
    return;
  }

  showSuccessPopup('Feedback submitted successfully! Thank you.');
}

// ==================== ADMIN DASHBOARD & SIDEBAR TABS ====================
function switchTab(index) {
  const btns = document.querySelectorAll('.sidebar-btn');
  const contents = document.querySelectorAll('.tab-content');

  btns.forEach((b, i) => b.classList.toggle('active', i === index));
  contents.forEach((c, i) => c.classList.toggle('active', i === index));

  // Close sidebar on mobile after clicking a tab
  const sidebar = document.getElementById('admin-sidebar-menu');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (sidebar) sidebar.classList.remove('open');
  if (backdrop) backdrop.classList.remove('show');

  if (index === 0) loadDashboardMetrics();
  if (index === 1 || index === 2) loadCustomers();
  if (index === 3) loadUsersList();
  if (index === 5) loadQuestionsList();
  if (index === 6) loadFeedbacksReport();
}

async function loadAdminDashboard() {
  await loadDashboardMetrics();
  await loadCustomers();
  initRealtimeAlerts();
  
  if (window.Notification && Notification.permission !== 'granted') {
    Notification.requestPermission();
  }
}

async function loadDashboardMetrics() {
  const { data, error } = await db.from('customer_feedbacks').select('*');
  if (error || !data) return;

  let goodCount = 0;
  let badCount = 0;
  let resolvedCount = 0;
  let pendingCount = 0;

  data.forEach(item => {
    if (item.response_type === 'Good') goodCount++;
    if (item.response_type === 'Bad') badCount++;
    if (item.status === 'Resolved') resolvedCount++;
    if (item.status === 'Pending') pendingCount++;
  });

  document.getElementById('stat-good-count').innerText = goodCount;
  document.getElementById('stat-bad-count').innerText = badCount;
  document.getElementById('stat-resolved-count').innerText = resolvedCount;
  document.getElementById('stat-pending-count').innerText = pendingCount;

  renderFeedbackChart(goodCount, badCount, resolvedCount, pendingCount);
}

function renderFeedbackChart(good, bad, resolved, pending) {
  const ctx = document.getElementById('feedbackChart').getContext('2d');
  
  if (feedbackChartInstance) {
    feedbackChartInstance.destroy();
  }

  feedbackChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Good Feedback', 'Bad Feedback', 'Resolved', 'Pending'],
      datasets: [{
        label: 'Feedback Analytics',
        data: [good, bad, resolved, pending],
        backgroundColor: [
          'rgba(16, 185, 129, 0.8)',
          'rgba(239, 68, 68, 0.8)',
          'rgba(59, 130, 246, 0.8)',
          'rgba(245, 158, 11, 0.8)'
        ],
        borderColor: [
          '#10b981',
          '#ef4444',
          '#3b82f6',
          '#f59e0b'
        ],
        borderWidth: 2,
        borderRadius: 8
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0 } }
      }
    }
  });
}

function filterFeedbackByCard(sentiment) {
  switchTab(6);
  document.getElementById('filter-sentiment').value = sentiment;
  document.getElementById('filter-channel').value = 'all';
  document.getElementById('filter-status').value = 'all';
  loadFeedbacksReport();
}

function filterFeedbackByCardStatus(status) {
  switchTab(6);
  document.getElementById('filter-status').value = status;
  document.getElementById('filter-channel').value = 'all';
  document.getElementById('filter-sentiment').value = 'all';
  loadFeedbacksReport();
}

async function loadCustomers() {
  const { data, error } = await db.from('customers').select('*').order('created_at', { ascending: false });
  if (!error && data) {
    allCustomers = data;
    renderCustomerTable(allCustomers);
  }
}

function renderCustomerTable(customers) {
  const tbody = document.getElementById('customer-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (customers.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align:center;">No records found</td></tr>`;
    return;
  }

  customers.forEach(cust => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${cust.name}</td>
      <td>${cust.mobile}</td>
      <td>
        <div class="action-icons" style="display: flex; gap: 8px; align-items: center;">
          <a href="tel:${cust.mobile}" class="icon-btn" title="Call"><i class="fa-solid fa-phone" style="color: #10b981;"></i></a>
          <a href="https://wa.me/${cust.mobile.replace(/[^0-9]/g, '')}" target="_blank" class="icon-btn" title="WhatsApp"><i class="fa-brands fa-whatsapp" style="color: #25d366;"></i></a>
          <button onclick="deleteCustomer('${cust.id}')" style="background: #ef4444; padding: 4px 8px; font-size: 0.8rem; width: auto; margin: 0;" title="Delete Customer"><i class="fa-solid fa-trash"></i></button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

async function deleteCustomer(id) {
  if (confirm('Are you sure you want to delete this customer record?')) {
    const { error } = await db.from('customers').delete().eq('id', id);
    if (error) {
      alert('Error deleting customer: ' + error.message);
    } else {
      loadCustomers();
    }
  }
}

function filterCustomerList() {
  const query = document.getElementById('search-cust').value.toLowerCase();
  const filtered = allCustomers.filter(c => 
    c.name.toLowerCase().includes(query) || c.mobile.toLowerCase().includes(query)
  );
  renderCustomerTable(filtered);
}

// ==================== REAL-TIME LISTENER SETUP ====================
function initRealtimeAlerts() {
  if (window.feedbackChannel) {
    db.removeChannel(window.feedbackChannel);
  }

  window.feedbackChannel = db.channel('realtime:customer_feedbacks')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'customer_feedbacks' },
      (payload) => {
        const newFeedback = payload.new;
        
        if (newFeedback && newFeedback.response_type === 'Bad') {
          const alertMsg = `Negative Feedback Alert! Customer: ${newFeedback.customer_name} (${newFeedback.category.toUpperCase()})`;
          
          showToast(alertMsg);
          
          if (window.Notification && Notification.permission === 'granted') {
            new Notification("⚠️ Negative Feedback Received!", {
              body: `${newFeedback.customer_name} gave a bad rating in ${newFeedback.category} shopping.`,
              icon: 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png'
            });
          }

          const activeTab = document.querySelector('.tab-content.active');
          if (activeTab && activeTab.id === 'tab-dashboard-overview') {
            loadDashboardMetrics();
          } else if (activeTab && activeTab.id === 'tab-fb-reports') {
            loadFeedbacksReport();
          }
        }
      }
    )
    .subscribe();
}

function showToast(message) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'alert-toast';
  toast.innerHTML = `
    <i class="fa-solid fa-triangle-exclamation" style="font-size: 1.5rem; color: #ef4444;"></i>
    <div>
      <strong style="font-size: 0.95rem;">Instant Alert</strong>
      <div style="font-size: 0.85rem; margin-top: 2px;">${message}</div>
    </div>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 6000);
}

// ==================== ADMIN: QUESTIONS MANAGEMENT ====================
function switchQCategory(category) {
  currentAdminQCategory = category;
  
  const catDropdown = document.getElementById('new-question-category');
  if (catDropdown) catDropdown.value = category;

  const qBtns = document.querySelectorAll('.q-tab-btn');
  qBtns.forEach(b => {
    if (b.innerText.toLowerCase().includes(category)) {
      b.style.backgroundColor = '#4f46e5';
    } else {
      b.style.backgroundColor = '#6b7280';
    }
  });
  loadQuestionsList();
}

document.getElementById('add-question-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const editId = document.getElementById('edit-question-id').value;
  const text = document.getElementById('new-question-text').value.trim();
  const options = document.getElementById('new-question-options').value.trim();
  const sortOrder = parseInt(document.getElementById('new-question-sort').value) || 0;
  const selectedCategory = document.getElementById('new-question-category').value;

  if (editId) {
    const { error } = await db.from('feedback_questions').update({
      question_text: text,
      options: options,
      sort_order: sortOrder,
      category: selectedCategory
    }).eq('id', editId);

    if (error) alert('Error: ' + error.message);
    else {
      alert('Question updated successfully!');
      resetQuestionForm();
      loadQuestionsList();
    }
  } else {
    const { error } = await db.from('feedback_questions').insert([{
      question_text: text,
      options: options,
      sort_order: sortOrder,
      category: selectedCategory,
      is_active: true
    }]);

    if (error) alert('Error: ' + error.message);
    else {
      alert('Question added successfully!');
      resetQuestionForm();
      loadQuestionsList();
    }
  }
});

async function loadQuestionsList() {
  const { data } = await db.from('feedback_questions')
    .select('*')
    .eq('category', currentAdminQCategory)
    .order('sort_order', { ascending: true });

  const container = document.getElementById('questions-list-container');
  if (!container) return;
  
  if (!data || data.length === 0) {
    container.innerHTML = `<p>No questions added for ${currentAdminQCategory} yet.</p>`;
    return;
  }

  let html = `<table><thead><tr><th>Order</th><th>Question & Options</th><th>Status</th><th>Actions</th></tr></thead><tbody>`;
  data.forEach(q => {
    const statusColor = q.is_active ? '#10b981' : '#ef4444';
    const statusText = q.is_active ? 'Active' : 'Inactive';
    
    html += `
      <tr>
        <td style="text-align: center; font-weight: bold;">${q.sort_order}</td>
        <td>
          <strong>${q.question_text}</strong><br>
          <small style="color: #6b7280;">Options: ${q.options || '-'}</small>
        </td>
        <td><span style="color: ${statusColor}; font-weight: 600;">${statusText}</span></td>
        <td>
          <div style="display: flex; gap: 5px; flex-wrap: wrap;">
            <button onclick="editQuestion('${q.id}', '${q.question_text.replace(/'/g, "\\'")}', '${q.options.replace(/'/g, "\\'")}', ${q.sort_order}, '${q.category}')" style="background: #3b82f6; padding: 4px 8px; font-size: 0.8rem; width: auto; margin:0;">Edit</button>
            <button onclick="toggleQuestionStatus('${q.id}', ${q.is_active})" style="background: #f59e0b; padding: 4px 8px; font-size: 0.8rem; width: auto; margin:0;">${q.is_active ? 'Deactivate' : 'Activate'}</button>
            <button onclick="deleteQuestion('${q.id}')" style="background: #ef4444; padding: 4px 8px; font-size: 0.8rem; width: auto; margin:0;">Delete</button>
          </div>
        </td>
      </tr>
    `;
  });
  html += `</tbody></table>`;
  container.innerHTML = html;
}

function editQuestion(id, text, options, sortOrder, category) {
  document.getElementById('edit-question-id').value = id;
  document.getElementById('new-question-text').value = text;
  document.getElementById('new-question-options').value = options;
  document.getElementById('new-question-sort').value = sortOrder;
  
  const catDropdown = document.getElementById('new-question-category');
  if (catDropdown && category) catDropdown.value = category;
  
  document.getElementById('form-mode-label').innerText = 'Edit Question';
  document.getElementById('save-q-btn').innerText = 'Update Question';
  document.getElementById('cancel-edit-btn').style.display = 'inline-block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetQuestionForm() {
  document.getElementById('add-question-form').reset();
  document.getElementById('edit-question-id').value = '';
  document.getElementById('form-mode-label').innerText = 'Add New Question';
  document.getElementById('save-q-btn').innerText = 'Save Question';
  document.getElementById('cancel-edit-btn').style.display = 'none';
  document.getElementById('new-question-sort').value = '0';
  
  const catDropdown = document.getElementById('new-question-category');
  if (catDropdown) catDropdown.value = currentAdminQCategory;
}

async function toggleQuestionStatus(id, currentStatus) {
  await db.from('feedback_questions').update({ is_active: !currentStatus }).eq('id', id);
  loadQuestionsList();
}

async function deleteQuestion(id) {
  if (confirm('Are you sure you want to delete this question?')) {
    await db.from('feedback_questions').delete().eq('id', id);
    loadQuestionsList();
  }
}

// ==================== FEEDBACK REPORTS & FILTERS ====================
async function loadFeedbacksReport() {
  const channelFilter = document.getElementById('filter-channel').value;
  const sentimentFilter = document.getElementById('filter-sentiment').value;
  const statusFilter = document.getElementById('filter-status').value;

  let query = db.from('customer_feedbacks').select('*').order('created_at', { ascending: false });

  if (channelFilter !== 'all') query = query.eq('category', channelFilter);
  if (sentimentFilter !== 'all') query = query.eq('response_type', sentimentFilter);
  if (statusFilter !== 'all') query = query.eq('status', statusFilter);

  const { data, error } = await query;
  const container = document.getElementById('feedbacks-table-container');
  if (!container) return;

  if (error || !data || data.length === 0) {
    container.innerHTML = `<p>No feedbacks found matching filters.</p>`;
    return;
  }

  let html = `<table><thead><tr><th>Channel</th><th>Customer Name</th><th>Mobile</th><th>Responses (Q & A)</th><th>Comment</th><th>Sentiment</th><th>Status</th><th>Date</th><th>Action</th></tr></thead><tbody>`;
  
  data.forEach(f => {
    let qaString = '';
    if (f.feedback_data) {
      qaString = Object.entries(f.feedback_data)
        .map(([q, a]) => `<b>${q}:</b> ${a}`)
        .join(' | ');
    }

    const sentimentColor = f.response_type === 'Good' ? '#10b981' : '#ef4444';
    const statusColor = f.status === 'Resolved' ? '#10b981' : '#f59e0b';

    html += `
      <tr>
        <td style="text-transform: uppercase; font-weight: bold;">${f.category}</td>
        <td>${f.customer_name}</td>
        <td>${f.customer_mobile}</td>
        <td>${qaString}</td>
        <td>${f.comment || '-'}</td>
        <td><span style="color: ${sentimentColor}; font-weight: bold;">${f.response_type}</span></td>
        <td>
          <select onchange="updateFeedbackStatus('${f.id}', this.value)" style="padding: 4px; font-size: 0.85rem; color: ${statusColor}; font-weight: bold;">
            <option value="Pending" ${f.status === 'Pending' ? 'selected' : ''}>Pending</option>
            <option value="Resolved" ${f.status === 'Resolved' ? 'selected' : ''}>Resolved</option>
          </select>
        </td>
        <td>${new Date(f.created_at).toLocaleString()}</td>
        <td>
          <button onclick="deleteFeedback('${f.id}')" style="background: #ef4444; padding: 4px 8px; font-size: 0.8rem; width: auto; margin: 0;" title="Delete Feedback"><i class="fa-solid fa-trash"></i></button>
        </td>
      </tr>
    `;
  });
  html += `</tbody></table>`;
  container.innerHTML = html;
}

async function updateFeedbackStatus(id, newStatus) {
  const { error } = await db.from('customer_feedbacks').update({ status: newStatus }).eq('id', id);
  if (error) {
    alert('Error updating status: ' + error.message);
  } else {
    loadFeedbacksReport();
  }
}

async function deleteFeedback(id) {
  if (confirm('Are you sure you want to delete this feedback report?')) {
    const { error } = await db.from('customer_feedbacks').delete().eq('id', id);
    if (error) {
      alert('Error deleting feedback: ' + error.message);
    } else {
      loadFeedbacksReport();
    }
  }
}

async function exportFeedbackExcel() {
  const channelFilter = document.getElementById('filter-channel').value;
  const sentimentFilter = document.getElementById('filter-sentiment').value;
  const statusFilter = document.getElementById('filter-status').value;

  let query = db.from('customer_feedbacks').select('*');

  if (channelFilter !== 'all') query = query.eq('category', channelFilter);
  if (sentimentFilter !== 'all') query = query.eq('response_type', sentimentFilter);
  if (statusFilter !== 'all') query = query.eq('status', statusFilter);

  const { data, error } = await query;
  if (error || !data || data.length === 0) {
    alert('No feedback data found for selected filters.');
    return;
  }

  const excelData = data.map(item => {
    let rowObj = {
      'Channel': item.category.toUpperCase(),
      'Customer Name': item.customer_name,
      'Mobile Number': item.customer_mobile
    };

    if (item.feedback_data) {
      for (let [q, a] of Object.entries(item.feedback_data)) {
        rowObj[q] = a;
      }
    }

    rowObj['Comment'] = item.comment || '';
    rowObj['Sentiment'] = item.response_type;
    rowObj['Status'] = item.status;
    rowObj['Date Submitted'] = new Date(item.created_at).toLocaleString();
    return rowObj;
  });

  const worksheet = XLSX.utils.json_to_sheet(excelData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Filtered Feedbacks");
  XLSX.writeFile(workbook, `Customer_Feedbacks_${channelFilter}.xlsx`);
}

// ==================== EXCEL EXPORT (Customers) ====================
async function exportToExcel() {
  const filterType = document.getElementById('report-filter').value;
  let query = db.from('customers').select('*');

  const now = new Date();
  if (filterType === 'day') {
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    query = query.gte('created_at', startOfDay);
  } else if (filterType === 'week') {
    const firstDayOfWeek = new Date(now.setDate(now.getDate() - now.getDay())).toISOString();
    query = query.gte('created_at', firstDayOfWeek);
  } else if (filterType === 'month') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    query = query.gte('created_at', startOfMonth);
  }

  const { data, error } = await query;
  if (error || !data || data.length === 0) {
    alert('No data found for selected filter.');
    return;
  }

  const excelData = data.map(item => ({
    'Customer Name': item.name,
    'Mobile Number': item.mobile,
    'Date Added': new Date(item.created_at).toLocaleString()
  }));

  const worksheet = XLSX.utils.json_to_sheet(excelData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Customers Report");
  XLSX.writeFile(workbook, `Customer_Report_${filterType}.xlsx`);
}

// ==================== USER MANAGEMENT ====================
document.getElementById('add-user-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('new-username').value.trim();
  const password = document.getElementById('new-password').value.trim();
  const role = document.getElementById('new-role').value;

  const { error } = await db.from('profiles').insert([{ username, password, role, status: 'active' }]);
  if (error) {
    alert('Error adding user: ' + error.message);
  } else {
    alert('User added successfully!');
    document.getElementById('add-user-form').reset();
    loadUsersList();
  }
});

async function loadUsersList() {
  const { data } = await db.from('profiles').select('*');
  const container = document.getElementById('users-list-container');
  if (!container) return;
  container.innerHTML = '<h4>Existing Users</h4>';

  if (data && data.length > 0) {
    let html = `<table style="margin-top: 10px;"><thead><tr><th>Username</th><th>Role</th><th>Status</th><th>Action</th></tr></thead><tbody>`;
    data.forEach(u => {
      html += `
        <tr>
          <td>${u.username}</td>
          <td>${u.role}</td>
          <td><span style="color: ${u.status === 'active' ? '#10b981' : '#ef4444'}">${u.status}</span></td>
          <td>
            <button onclick="toggleUserStatus('${u.id}', '${u.status}')" style="padding: 4px 8px; font-size: 0.80rem; width: auto; margin:0;">Toggle Status</button>
            <button onclick="deleteUser('${u.id}')" style="padding: 4px 8px; font-size: 0.80rem; width: auto; background: #ef4444; margin-left: 5px;">Delete</button>
          </td>
        </tr>
      `;
    });
    html += `</tbody></table>`;
    container.innerHTML += html;
  }
}

async function toggleUserStatus(id, currentStatus) {
  const newStatus = currentStatus === 'active' ? 'deactive' : 'active';
  await db.from('profiles').update({ status: newStatus }).eq('id', id);
  loadUsersList();
}

async function deleteUser(id) {
  if (confirm('Are you sure you want to delete this user?')) {
    await db.from('profiles').delete().eq('id', id);
    loadUsersList();
  }
}

// ==================== SETTINGS & BRANDING (FILE UPLOAD) ====================
async function saveSettings() {
  const fileInput = document.getElementById('setting-logo-file');
  const primaryColorInput = document.getElementById('setting-primary-color');
  const bodyColorInput = document.getElementById('setting-body-color');

  const primary_color = primaryColorInput ? primaryColorInput.value : '#4f46e5';
  const body_color = bodyColorInput ? bodyColorInput.value : '#f3f4f6';

  let logo_url = null;

  if (fileInput && fileInput.files && fileInput.files.length > 0) {
    const file = fileInput.files[0];
    const fileName = `logo_${Date.now()}_${file.name}`;

    const { data: uploadData, error: uploadError } = await db.storage
      .from('logos')
      .upload(fileName, file);

    if (uploadError) {
      alert('Error uploading logo image: ' + uploadError.message);
      return;
    }

    const { data: publicUrlData } = db.storage.from('logos').getPublicUrl(fileName);
    logo_url = publicUrlData.publicUrl;
  }

  let updateObj = { id: 1, primary_color, body_color };
  if (logo_url) {
    updateObj.logo_url = logo_url;
  }

  const { error } = await db.from('settings').upsert(updateObj);

  if (error) {
    alert('Error saving settings: ' + error.message);
  } else {
    alert('Settings updated successfully!');
    loadAppSettings();
  }
}
