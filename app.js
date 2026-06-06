// State Management
let currentUser = null;
let userRole = 'user'; // 'user' or 'admin'
let complaints = [];
try {
    const storedComplaints = localStorage.getItem('aura_complaints');
    if (storedComplaints) complaints = JSON.parse(storedComplaints);
} catch(e) { console.error("Error parsing complaints", e); }

let contacts = [];
try {
    const storedContacts = localStorage.getItem('aura_contacts');
    if (storedContacts) contacts = JSON.parse(storedContacts);
} catch(e) { console.error("Error parsing contacts", e); }

let aura_users = {};
let adminDashboardFilter = 'All'; 
let activities = [];
let complaintToPenalize = null;
try {
    const storedUsers = localStorage.getItem('aura_users');
    if (storedUsers) aura_users = JSON.parse(storedUsers);
    
    const storedActivities = localStorage.getItem('aura_activities');
    if (storedActivities) activities = JSON.parse(storedActivities);
} catch(e) { console.error("Error parsing users/activities", e); }

const PREDEFINED_USERS = {
    "publicadmin": { name: "Public Department Admin", password: "1234", role: "admin", department: "Public Department" },
    "wateradmin": { name: "Water Department Admin", password: "1234", role: "admin", department: "Water Department" },
    "electricityadmin": { name: "Electricity Department Admin", password: "1234", role: "admin", department: "Electricity Department" },
    "municipaladmin": { name: "Municipal Department Admin", password: "1234", role: "admin", department: "Municipal Department" },
    "policeadmin": { name: "Police Department Admin", password: "1234", role: "admin", department: "Police Department" },
    "otheradmin": { name: "Other Department Admin", password: "1234", role: "admin", department: "Other" }
};

if (Object.keys(aura_users).length === 0) {
    aura_users = {
        "user1": { name: "Test User", password: "user123", role: "user", email: "user1@example.com", phone: "1234567890", address: "123 Main St", state: "Tamil Nadu", pincode: "600001", gender: "Male" },
        "worker1": { name: "Test Worker", password: "worker123", role: "worker", email: "worker1@example.com", phone: "0987654321", address: "456 Side St", state: "Tamil Nadu", pincode: "600002", gender: "Male" },
        ...PREDEFINED_USERS
    };
} else {
    // Ensure admins always exist even if other users are loaded
    Object.assign(aura_users, PREDEFINED_USERS);
}

// One-time save to ensure localStorage is in sync
localStorage.setItem('aura_users', JSON.stringify(aura_users));


function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result);
        reader.onerror = error => reject(error);
    });
}

function compressImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (e) => {
            const img = new Image();
            img.src = e.target.result;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                const MAX_WIDTH = 800;
                const MAX_HEIGHT = 800;
                let width = img.width;
                let height = img.height;
                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        width *= MAX_HEIGHT / height;
                        height = MAX_HEIGHT;
                    }
                }
                canvas.width = width;
                canvas.height = height;
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', 0.6));
            };
            img.onerror = (err) => reject(err);
        };
        reader.onerror = error => reject(error);
    });
}

function compressAndWatermarkImage(file, workerName) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (e) => {
            const img = new Image();
            img.src = e.target.result;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                
                // Max width/height for compression
                const MAX_WIDTH = 1200;
                const MAX_HEIGHT = 1200;
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        width *= MAX_HEIGHT / height;
                        height = MAX_HEIGHT;
                    }
                }

                canvas.width = width;
                canvas.height = height;

                // Draw compressed image
                ctx.drawImage(img, 0, 0, width, height);

                // Add watermark
                ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
                ctx.fillRect(0, height - 60, width, 60);

                ctx.font = "20px 'Inter', sans-serif";
                ctx.fillStyle = "white";
                const timestamp = new Date().toLocaleString();
                const watermarkText = `Repaired by: ${workerName || 'Worker'} | Time: ${timestamp}`;
                
                ctx.fillText(watermarkText, 20, height - 25);

                const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
                resolve(dataUrl);
            };
            img.onerror = error => reject(error);
        };
        reader.onerror = error => reject(error);
    });
}

function extractLocationFromImage(file) {
    if (typeof EXIF === 'undefined') return;
    
    EXIF.getData(file, function() {
        const lat = EXIF.getTag(this, "GPSLatitude");
        const lng = EXIF.getTag(this, "GPSLongitude");
        const latRef = EXIF.getTag(this, "GPSLatitudeRef") || "N";
        const lngRef = EXIF.getTag(this, "GPSLongitudeRef") || "E";

        if (lat && lng) {
            const latDec = (lat[0] + lat[1]/60 + lat[2]/3600) * (latRef === "S" ? -1 : 1);
            const lngDec = (lng[0] + lng[1]/60 + lng[2]/3600) * (lngRef === "W" ? -1 : 1);

            document.getElementById('complaint-lat').value = latDec;
            document.getElementById('complaint-lng').value = lngDec;

            if (submitMap) {
                const latlng = L.latLng(latDec, lngDec);
                submitMap.setView(latlng, 15);
                if (submitMarker) submitMap.removeLayer(submitMarker);
                submitMarker = L.marker(latlng).addTo(submitMap);
            }

            reverseGeocode(latDec, lngDec).then(address => {
                document.getElementById('complaint-location').value = address;
                showToast("Location extracted from photo!", "success");
            });
        }
    });
}

// Constants
const SLA_HOURS = 48; // Default SLA

// Validation System
const validators = {
    email: (val) => {
        const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return re.test(val) ? '' : (i18n[currentLang].err_email || 'Invalid email format');
    },
    phone: (val) => {
        const re = /^\d{10}$/;
        return re.test(val) ? '' : (i18n[currentLang].err_phone || 'Phone number must be exactly 10 digits');
    },
    text: (val) => {
        return val.trim() !== '' ? '' : (i18n[currentLang].err_text || 'Field cannot be empty or just spaces');
    }
};

function showError(inputEl, message) {
    let errorEl = inputEl.parentElement.nextElementSibling;
    if (!errorEl || !errorEl.classList.contains('error-text')) {
        errorEl = document.createElement('div');
        errorEl.className = 'error-text';
        inputEl.parentElement.after(errorEl);
    }
    errorEl.textContent = message;
    inputEl.parentElement.classList.add('error-highlight');
}

function clearError(inputEl) {
    let errorEl = inputEl.parentElement.nextElementSibling;
    if (errorEl && errorEl.classList.contains('error-text')) {
        errorEl.remove();
    }
    inputEl.parentElement.classList.remove('error-highlight');
}

function validateField(inputEl) {
    const type = inputEl.type;
    const tagName = inputEl.tagName;
    let val = inputEl.value;
    
    if (inputEl.hasAttribute('required') && (!val || val.trim() === '')) {
        showError(inputEl, i18n[currentLang].err_required || 'This field is required');
        return false;
    }
    if ((!val || val.trim() === '') && !inputEl.hasAttribute('required')) {
        clearError(inputEl);
        return true;
    }

    if (type === 'email') {
        const err = validators.email(val);
        if (err) { showError(inputEl, err); return false; }
    } else if (type === 'tel') {
        const err = validators.phone(val);
        if (err) { showError(inputEl, err); return false; }
    } else if (type === 'text' || tagName === 'TEXTAREA') {
        const err = validators.text(val);
        if (err) { showError(inputEl, err); return false; }
    }
    
    clearError(inputEl);
    return true;
}

function validateForm(formId) {
    const form = document.getElementById(formId);
    if (!form) return true;
    let isValid = true;
    const inputs = form.querySelectorAll('input, textarea, select');
    inputs.forEach(input => {
        if (input.type !== 'submit' && input.type !== 'button' && input.type !== 'hidden' && input.type !== 'file' && input.type !== 'checkbox') {
            if (!validateField(input)) {
                isValid = false;
            }
        }
    });
    return isValid;
}

function setupFormValidation() {
    const forms = ['login-form', 'profile-form', 'worker-profile-form', 'complaint-form'];
    forms.forEach(formId => {
        const form = document.getElementById(formId);
        if (!form) return;
        const inputs = form.querySelectorAll('input, textarea, select');
        inputs.forEach(input => {
            if (input.type !== 'submit' && input.type !== 'button' && input.type !== 'hidden' && input.type !== 'file' && input.type !== 'checkbox') {
                input.addEventListener('input', () => validateField(input));
                input.addEventListener('blur', () => validateField(input));
                input.addEventListener('change', () => validateField(input));
            }
        });
    });
}

// DOM Elements
const pages = {
    login: document.getElementById('sec-login'),
    user: document.getElementById('sec-user'),
    admin: document.getElementById('sec-admin'),
    nav: document.getElementById('main-nav')
};

const views = {
    'user-submit': document.getElementById('user-submit'),
    'user-track': document.getElementById('user-track'),
    'user-profile': document.getElementById('user-profile'),
    'user-help': document.getElementById('user-help'),
    'admin-overview': document.getElementById('admin-overview'),
    'admin-archive': document.getElementById('admin-archive'),
    'admin-worker-messages': document.getElementById('admin-worker-messages'),
    'worker-tasks': document.getElementById('worker-tasks'),
    'worker-profile': document.getElementById('worker-profile'),
    'admin-leaderboard': document.getElementById('admin-leaderboard'),
    'admin-analytics': document.getElementById('admin-analytics'),
    'admin-feedback': document.getElementById('admin-feedback'),
    'admin-map-dashboard': document.getElementById('admin-map-dashboard'),
    'admin-queries': document.getElementById('admin-queries')
};
window.currentLang = 'en';
const i18n = {
    'en': {
        login_title: 'Welcome to Portal',
        login_sub: 'Government Grievance Management',
        user_role: 'User', admin_role: 'Admin', worker_role: 'Worker', btn_login: 'Secure Login',
        nav_submit: 'Submit Complaint', nav_track: 'Track Status', nav_profile: 'Profile', nav_help: 'Help', nav_govt_services: 'Govt Services',
        nav_overview: 'Overview', citizen_services_directory: 'Citizen Services Directory', tbl_service_name: 'Service Name', tbl_service_use: 'Use', tbl_official_link: 'Official Link',
        title_submit: 'Register a Grievance',
        select_dept: 'Select Department', dept_pw: 'Public Department', dept_water: 'Water Department', dept_elec: 'Electricity Department', dept_muni: 'Municipal Department', dept_police: 'Police Department', dept_other: 'Other',
        enter_loc: 'Enter Location', desc_issue: 'Describe the issue... (e.g., The street light is broken)', mark_emergency: 'Mark as Emergency / Critical Issue', btn_submit: 'Submit Complaint',
        title_track: 'Track Your Complaints', search_track: 'Enter Complaint ID (e.g. CMP-2026-0001)', btn_track: 'Track',
        title_profile: 'Profile Details', btn_save_prof: 'Save Profile',
        profile_name: 'Full Name', profile_phone: 'Phone Number', profile_email: 'Email Address', profile_address: 'Residential Address',
        timeline_submitted: 'Submitted', timeline_assigned: 'Assigned to', timeline_pending_action: 'Pending action', timeline_in_progress: 'In Progress', timeline_working: 'Working on resolution', timeline_resolved: 'Resolved', timeline_closed: 'Closed', lbl_not_provided: 'Not provided', lbl_admin_reply: 'Admin Reply Photo:',
        status_pending: 'Pending', status_assigned: 'Assigned', status_progress: 'In Progress', status_resolved: 'Resolved', status_rejected: 'Rejected',
        priority_high: 'High', priority_medium: 'Medium',
        admin_overview: 'Overview', admin_archive: 'Archive', admin_stat_total: 'Total', admin_stat_pending: 'Pending', admin_stat_resolved: 'Resolved', admin_stat_critical: 'Critical',
        msg_profile_req: 'Please complete your profile before submitting complaints.',
        msg_invalid_complaint: 'Invalid complaint detected. Please enter a meaningful issue (e.g. road, water, electricity).',
        msg_media_req: 'Please attach at least one photo or video evidence.',
        btn_delete: 'Delete',
        assigned_worker: 'Assigned Worker:',
        worker_title: 'Assigned Tasks',
        worker_stat_completed: 'Tasks Completed',
        nav_worker_tasks: 'My Tasks',
        login_username: 'Username',
        login_password: 'Password',
        login_remember: 'Remember me',
        login_forgot: 'Forgot Password?',
        lbl_image: 'Image',
        lbl_no_image: 'No image',
        lbl_video: 'Video',
        lbl_no_video: 'No video',
        lbl_pinpoint: 'Pinpoint Incident Location',
        lbl_auto_detect: 'Auto Detect',
        nav_map_view: 'Map View',
        nav_archive: 'Archive',
        admin_map_title: 'Global Map View',
        admin_archive_title: 'Complaint Archive',
        admin_archive_desc: 'Past complaints that have been Resolved or Rejected.',
        stat_total: 'Total',
        stat_pending: 'Pending',
        stat_resolved: 'Resolved',
        stat_critical: 'Critical',
        modal_title: 'Complaint Details',
        modal_user_info: 'User Info',
        modal_desc: 'Description',
        modal_ai: 'AI Analysis',
        modal_sla: 'SLA Timer',
        modal_assign: 'Assign Status',
        modal_worker_ph: 'Enter worker name...',
        modal_update_status: 'Update Status',
        modal_attach_photo: 'Attach Photo Reply (For User)',
        modal_save: 'Save Changes',
        chat_title: 'Aura Assistant',
        chat_welcome: 'Hello! I am Aura. How can I help you file a grievance today? (Tamil/English supported)',
        chat_ph: 'Type a message...',
        msg_no_id_match: 'No complaint found with that ID.',
        msg_no_complaints: 'You have no complaints.',
        msg_no_active: 'No active complaints match filters.',
        msg_no_archived: 'No archived complaints found.',
        select_priority: 'Select Priority',
        priority_low: 'Low',
        priority_high: 'High',
        priority_urgent: 'Urgent',
        err_email: 'Invalid email format',
        err_phone: 'Phone number must be exactly 10 digits',
        err_text: 'Field cannot be empty or just spaces',
        err_required: 'This field is required',
        err_profile: 'Please fix the errors in your profile',
        err_login: 'Please fix the errors before logging in',
        err_worker: 'Please fix the errors in your worker profile',
        err_complaint: 'Please fill all required fields correctly.',
        btn_signup: 'Sign Up',
        btn_create_acc: 'Create Account',
        signup_name: 'Full Name',
        signup_username: 'Choose Username',
        signup_email: 'Email Address',
        signup_phone: 'Phone Number (10 digits)',
        signup_password: 'Create Password',
        signup_state: 'Select State',
        signup_pincode: 'Pincode (6 digits)',
        signup_address: 'Full Address',
        gender_male: 'Male',
        gender_female: 'Female',
        text_already_acc: 'Already have an account?',
        btn_login_link: 'Login',
        help_title: 'Help & Tutorials',
        help_step1_title: 'Registering a Complaint',
        help_step1_desc1: '1. Go to "Submit Complaint".',
        help_step1_desc2: '2. Select the concerned Department (or choose Other to type your own).',
        help_step1_desc3: '3. Provide the location of the incident. You can use the "Auto Detect" button for accuracy.',
        help_step1_desc4: '4. Describe the issue clearly in the text box. You can also use Voice Input.',
        help_step1_desc5: '5. Upload any supporting photos or videos.',
        help_step1_desc6: '6. Click "Submit Complaint".',
        help_step2_title: 'Tracking Status',
        help_step2_desc1: '1. Navigate to "Track Status".',
        help_step2_desc2: '2. You will see a list of all your submitted complaints.',
        help_step2_desc3: '3. Check the progress timeline to see if a worker has been assigned or if the issue is resolved.',
        help_step2_desc4: '4. Once assigned, you will see the worker\'s name and contact number.',
        help_step3_title: 'Contacting Support',
        help_step3_desc1: '1. Inside the "Track Status" tab, click the "Chat" button on any active complaint.',
        help_step3_desc2: '2. Send real-time messages to the Admin regarding your issue.',
        help_step3_desc3: '3. You will receive notifications when the Admin replies.',
        help_step3_desc4: '4. For urgent issues, clearly state your emergency in the chat.'
    },
    'ta': {
        login_title: 'வலைத்தளத்திற்கு வரவேற்கிறோம்',
        login_sub: 'அரசு குறை தீர்க்கும் அமைப்பு',
        user_role: 'பயனர்', admin_role: 'நிர்வாகி', worker_role: 'பணியாளர்', btn_login: 'உள்நுழைய',
        nav_submit: 'குறையைப் பதிவு செய்', nav_track: 'நிலையை அறி', nav_profile: 'சுயவிவரம்', nav_help: 'உதவி',
        nav_overview: 'மேலோட்டம்',
        title_submit: 'குறையைப் பதிவு செய்',
        select_dept: 'துறையைத் தேர்ந்தெடுக்கவும்', dept_pw: 'பொதுத்துறை', dept_water: 'குடிநீர் வாரியம்', dept_elec: 'மின்சார வாரியம்', dept_muni: 'நகராட்சி', dept_police: 'காவல்துறை', dept_other: 'மற்றவை',
        enter_loc: 'இடத்தை உள்ளிடவும்', desc_issue: 'பிரச்சனையை விவரிக்கவும்... (உதா: தெரு விளக்கு எரியவில்லை)', mark_emergency: 'அவசர பிரச்னையாக குறிக்கவும்', btn_submit: 'சமர்ப்பி',
        title_track: 'குறைகளை கண்காணிக்கவும்', search_track: 'குறை எண் உள்ளிடவும் (உதா: CMP-2026-0001)', btn_track: 'தேடு',
        title_profile: 'சுயவிவர விவரங்கள்', btn_save_prof: 'சுயவிவரத்தை சேமி',
        profile_name: 'முழு பெயர்', profile_phone: 'தொலைபேசி எண்', profile_email: 'மின்னஞ்சல் முகவரி', profile_address: 'குடியிருப்பு முகவரி',
        timeline_submitted: 'சமர்ப்பிக்கப்பட்டது', timeline_assigned: 'ஒதுக்கப்பட்டுள்ளது', timeline_pending_action: 'நடவடிக்கை நிலுவையில் உள்ளது', timeline_in_progress: 'செயல்பாட்டில் உள்ளது', timeline_working: 'தீர்வு காணப்படுகிறது', timeline_resolved: 'தீர்க்கப்பட்டது', timeline_closed: 'மூடப்பட்டது', lbl_not_provided: 'வழங்கப்படவில்லை', lbl_admin_reply: 'நிர்வாகி பதிலளித்த புகைப்படம்:',
        status_pending: 'நிலுவையில் உள்ளது', status_assigned: 'ஒதுக்கப்பட்டுள்ளது', status_progress: 'செயல்பாட்டில்', status_resolved: 'தீர்க்கப்பட்டது', status_rejected: 'நிராகரிக்கப்பட்டது',
        priority_high: 'அதிகம்', priority_medium: 'நடுத்தரம்',
        admin_overview: 'மேலோட்டம்', admin_archive: 'காப்பகம்', admin_stat_total: 'மொத்தம்', admin_stat_pending: 'நிலுவையில்', admin_stat_resolved: 'தீர்க்கப்பட்டது', admin_stat_critical: 'அவசரம்',
        msg_profile_req: 'குறைகளை பதிவு செய்யும் முன் உங்கள் சுயவிவரத்தை நிரப்பவும்.',
        msg_invalid_complaint: 'தவறான குறை கண்டறியப்பட்டது. சரியான பிரச்னையை உள்ளிடவும்.',
        msg_media_req: 'குறைந்தபட்சம் ஒரு புகைப்படம் அல்லது வீடியோவை இணைக்கவும்.',
        btn_delete: 'நீக்கு',
        assigned_worker: 'ஒதுக்கப்பட்ட பணியாளர்:',
        worker_title: 'ஒதுக்கப்பட்ட பணிகள்',
        worker_stat_completed: 'முடிக்கப்பட்ட பணிகள்',
        nav_worker_tasks: 'என் பணிகள்',
        login_username: 'பயனர்பெயர்',
        login_password: 'கடவுச்சொல்',
        login_remember: 'என்னை நினைவில் கொள்',
        login_forgot: 'கடவுச்சொல் மறந்துவிட்டதா?',
        lbl_image: 'புகைப்படம்',
        lbl_no_image: 'புகைப்படம் இல்லை',
        lbl_video: 'காணொளி',
        lbl_no_video: 'காணொளி இல்லை',
        lbl_pinpoint: 'சம்பவ இடத்தை குறிக்கவும்',
        lbl_auto_detect: 'தானியங்கி கண்டறிதல்',
        nav_map_view: 'வரைபடப் பார்வை',
        nav_archive: 'காப்பகம்',
        admin_map_title: 'உலகளாவிய வரைபடப் பார்வை',
        admin_archive_title: 'குறை காப்பகம்',
        admin_archive_desc: 'தீர்க்கப்பட்ட அல்லது நிராகரிக்கப்பட்ட கடந்தகால குறைகள்.',
        stat_total: 'மொத்தம்',
        stat_pending: 'நிலுவையில்',
        stat_resolved: 'தீர்க்கப்பட்டது',
        stat_critical: 'அவசரம்',
        modal_title: 'குறை விவரங்கள்',
        modal_user_info: 'பயனர் தகவல்',
        modal_desc: 'விளக்கம்',
        modal_ai: 'செயற்கை நுண்ணறிவு பகுப்பாய்வு',
        modal_sla: 'SLA நேரம்',
        modal_assign: 'பணியாளரை ஒதுக்கு',
        modal_worker_ph: 'பணியாளர் பெயரை உள்ளிடவும்...',
        modal_update_status: 'நிலையை புதுப்பிக்கவும்',
        modal_attach_photo: 'பதிலுக்கான புகைப்படத்தை இணைக்கவும் (பயனருக்கு)',
        modal_save: 'மாற்றங்களை சேமி',
        chat_title: 'ஆரா உதவியாளர்',
        chat_welcome: 'வணக்கம்! நான் ஆரா. இன்று நீங்கள் குறை பதிவு செய்ய நான் எவ்வாறு உதவ முடியும்? (தமிழ்/ஆங்கிலம் ஆதரிக்கப்படுகிறது)',
        chat_ph: 'ஒரு செய்தியை உள்ளிடவும்...',
        msg_no_id_match: 'அந்த எண்ணுடன் எந்த குறையும் காணப்படவில்லை.',
        msg_no_complaints: 'உங்களுக்கு எந்த குறைகளும் இல்லை.',
        msg_no_active: 'வடிகட்டிகளுடன் பொருந்தும் செயலில் உள்ள குறைகள் இல்லை.',
        msg_no_archived: 'காப்பகப்படுத்தப்பட்ட குறைகள் எதுவும் காணப்படவில்லை.',
        select_priority: 'முன்னுரிமையைத் தேர்ந்தெடுக்கவும்',
        priority_low: 'குறைந்த',
        priority_high: 'அதிக',
        priority_urgent: 'அவசரம்',
        err_email: 'மின்னஞ்சல் வடிவம் தவறானது',
        err_phone: 'தொலைபேசி எண் 10 இலக்கங்களில் இருக்க வேண்டும்',
        err_text: 'புலம் காலியாக இருக்கக்கூடாது',
        err_required: 'இந்த புலம் கட்டாயமாகும்',
        err_profile: 'உங்கள் சுயவிவரத்தில் உள்ள பிழைகளை சரிசெய்யவும்',
        err_login: 'உள்நுழையும் முன் பிழைகளை சரிசெய்யவும்',
        err_worker: 'உங்கள் பணியாளர் சுயவிவரத்தில் உள்ள பிழைகளை சரிசெய்யவும்',
        err_complaint: 'அனைத்து கட்டாய புலங்களையும் சரியாக நிரப்பவும்.',
        btn_signup: 'பதிவு செய்',
        btn_create_acc: 'கணக்கை உருவாக்கு',
        signup_name: 'முழு பெயர்',
        signup_username: 'பயனர்பெயரைத் தேர்வுசெய்க',
        signup_email: 'மின்னஞ்சல் முகவரி',
        signup_phone: 'தொலைபேசி எண் (10 இலக்கங்கள்)',
        signup_password: 'கடவுச்சொல்லை உருவாக்கவும்',
        signup_state: 'மாநிலத்தைத் தேர்ந்தெடுக்கவும்',
        signup_pincode: 'அஞ்சல் குறியீடு (6 இலக்கங்கள்)',
        signup_address: 'முழு முகவரி',
        gender_male: 'ஆண்',
        gender_female: 'பெண்',
        text_already_acc: 'ஏற்கனவே கணக்கு உள்ளதா?',
        btn_login_link: 'உள்நுழைய',
        help_title: 'உதவி மற்றும் பயிற்சிகள்',
        help_step1_title: 'புகாரை பதிவு செய்தல்',
        help_step1_desc1: '1. "குறையைப் பதிவு செய்" பகுதிக்கு செல்லவும்.',
        help_step1_desc2: '2. சம்பந்தப்பட்ட துறையைத் தேர்ந்தெடுக்கவும் (அல்லது மற்றவை என்பதைத் தேர்ந்தெடுக்கவும்).',
        help_step1_desc3: '3. சம்பவ இடத்தை வழங்கவும். துல்லியத்திற்காக "தானியங்கி கண்டறிதல்" பொத்தானைப் பயன்படுத்தலாம்.',
        help_step1_desc4: '4. உரை பெட்டியில் பிரச்சனையை தெளிவாக விவரிக்கவும். நீங்கள் குரல் உள்ளீட்டையும் பயன்படுத்தலாம்.',
        help_step1_desc5: '5. ஏதேனும் ஆதார புகைப்படங்கள் அல்லது வீடியோக்களை பதிவேற்றவும்.',
        help_step1_desc6: '6. "சமர்ப்பி" என்பதைக் கிளிக் செய்யவும்.',
        help_step2_title: 'நிலையை கண்காணித்தல்',
        help_step2_desc1: '1. "நிலையை அறி" பகுதிக்கு செல்லவும்.',
        help_step2_desc2: '2. நீங்கள் சமர்ப்பித்த அனைத்து புகார்களின் பட்டியலையும் காண்பீர்கள்.',
        help_step2_desc3: '3. ஒரு பணியாளர் ஒதுக்கப்பட்டுள்ளாரா அல்லது பிரச்சனை தீர்க்கப்பட்டுள்ளதா என்பதை அறிய முன்னேற்ற காலவரிசையை சரிபார்க்கவும்.',
        help_step2_desc4: '4. ஒதுக்கப்பட்டவுடன், பணியாளரின் பெயர் மற்றும் தொடர்பு எண்ணைக் காண்பீர்கள்.',
        help_step3_title: 'ஆதரவை தொடர்பு கொள்ளுதல்',
        help_step3_desc1: '1. "நிலையை அறி" தாவலுக்குள், ஏதேனும் செயலில் உள்ள புகாரில் "Chat" பொத்தானைக் கிளிக் செய்யவும்.',
        help_step3_desc2: '2. உங்கள் பிரச்சனை குறித்து நிர்வாகிக்கு நிகழ்நேர செய்திகளை அனுப்பவும்.',
        help_step3_desc3: '3. நிர்வாகி பதிலளிக்கும்போது நீங்கள் அறிவிப்புகளைப் பெறுவீர்கள்.',
        help_step3_desc4: '4. அவசர பிரச்சினைகளுக்கு, அரட்டையில் உங்கள் அவசரத்தை தெளிவாகக் குறிப்பிடவும்.'
    },
    'hi': {
        login_title: 'पोर्टल में आपका स्वागत है',
        login_sub: 'सरकारी शिकायत प्रबंधन',
        user_role: 'उपयोगकर्ता', admin_role: 'व्यवस्थापक', worker_role: 'कर्मचारी', btn_login: 'सुरक्षित लॉगिन',
        nav_submit: 'शिकायत दर्ज करें', nav_track: 'स्थिति ट्रैक करें', nav_profile: 'प्रोफाइल', nav_help: 'सहायता',
        nav_overview: 'अवलोकन',
        title_submit: 'शिकायत दर्ज करें',
        select_dept: 'विभाग चुनें', dept_pw: 'सार्वजनिक विभाग', dept_water: 'जल विभाग', dept_elec: 'बिजली विभाग', dept_muni: 'नगर विभाग', dept_police: 'पुलिस विभाग', dept_other: 'अन्य',
        enter_loc: 'स्थान दर्ज करें', desc_issue: 'समस्या का वर्णन करें... (जैसे, सड़क की बत्ती खराब है)', mark_emergency: 'आपातकाल के रूप में चिह्नित करें', btn_submit: 'शिकायत सबमिट करें',
        title_track: 'अपनी शिकायतें ट्रैक करें', search_track: 'शिकायत आईडी दर्ज करें (जैसे CMP-2026-0001)', btn_track: 'ट्रैक',
        title_profile: 'प्रोफाइल विवरण', btn_save_prof: 'प्रोफाइल सेव करें',
        profile_name: 'पूरा नाम', profile_phone: 'फोन नंबर', profile_email: 'ईमेल पता', profile_address: 'आवासीय पता',
        timeline_submitted: 'सबमिट किया गया', timeline_assigned: 'को सौंपा गया', timeline_pending_action: 'कार्रवाई लंबित', timeline_in_progress: 'प्रगति पर', timeline_working: 'समाधान पर कार्य जारी', timeline_resolved: 'सुलझ गया', timeline_closed: 'बंद', lbl_not_provided: 'प्रदान नहीं किया गया', lbl_admin_reply: 'व्यवस्थापक का उत्तर फोटो:',
        status_pending: 'लंबित', status_assigned: 'सौंपा गया', status_progress: 'प्रगति पर', status_resolved: 'सुलझ गया', status_rejected: 'अस्वीकृत',
        priority_high: 'उच्च', priority_medium: 'मध्यम',
        admin_overview: 'अवलोकन', admin_archive: 'संग्रह', admin_stat_total: 'कुल', admin_stat_pending: 'लंबित', admin_stat_resolved: 'सुलझ गया', admin_stat_critical: 'गंभीर',
        msg_profile_req: 'शिकायत दर्ज करने से पहले कृपया अपनी प्रोफाइल पूरी करें।',
        msg_invalid_complaint: 'अमान्य शिकायत पाई गई। कृपया कोई सार्थक समस्या दर्ज करें (जैसे सड़क, पानी, बिजली)।',
        msg_media_req: 'कृपया कम से कम एक फोटो या वीडियो साक्ष्य संलग्न करें।',
        btn_delete: 'हटाएं',
        assigned_worker: 'सौंपा गया कर्मचारी:',
        worker_title: 'सौंपे गए कार्य',
        worker_stat_completed: 'पूरे किए गए कार्य',
        nav_worker_tasks: 'मेरे कार्य',
        login_username: 'यूज़रनेम',
        login_password: 'पासवर्ड',
        login_remember: 'मुझे याद रखें',
        login_forgot: 'पासवर्ड भूल गए?',
        lbl_image: 'छवि',
        lbl_no_image: 'कोई छवि नहीं',
        lbl_video: 'वीडियो',
        lbl_no_video: 'कोई वीडियो नहीं',
        lbl_pinpoint: 'घटना स्थल को पिनपॉइंट करें',
        lbl_auto_detect: 'स्वतः पहचानें',
        nav_map_view: 'मानचित्र दृश्य',
        nav_archive: 'संग्रह',
        admin_map_title: 'वैश्विक मानचित्र दृश्य',
        admin_archive_title: 'शिकायत संग्रह',
        admin_archive_desc: 'पिछली शिकायतें जिन्हें सुलझाया या अस्वीकार किया गया है।',
        stat_total: 'कुल',
        stat_pending: 'लंबित',
        stat_resolved: 'सुलझ गया',
        stat_critical: 'गंभीर',
        modal_title: 'शिकायत विवरण',
        modal_user_info: 'उपयोगकर्ता जानकारी',
        modal_desc: 'विवरण',
        modal_ai: 'AI विश्लेषण',
        modal_sla: 'SLA टाइमर',
        modal_assign: 'कर्मचारी नियुक्त करें',
        modal_worker_ph: 'कर्मचारी का नाम दर्ज करें...',
        modal_update_status: 'स्थिति अपडेट करें',
        modal_attach_photo: 'फोटो उत्तर संलग्न करें (उपयोगकर्ता के लिए)',
        modal_save: 'परिवर्तन सेव करें',
        chat_title: 'Aura सहायक',
        chat_welcome: 'नमस्ते! मैं Aura हूँ। आज शिकायत दर्ज करने में मैं आपकी कैसे मदद कर सकती हूँ? (तमिल/अंग्रेजी समर्थित)',
        chat_ph: 'एक संदेश लिखें...',
        msg_no_id_match: 'उस आईडी से कोई शिकायत नहीं मिली।',
        msg_no_complaints: 'आपकी कोई शिकायत नहीं है।',
        msg_no_active: 'फिल्टर से मेल खाने वाली कोई सक्रिय शिकायत नहीं है।',
        msg_no_archived: 'कोई संग्रहीत शिकायत नहीं मिली।',
        select_priority: 'प्राथमिकता चुनें',
        priority_low: 'निम्न',
        priority_high: 'उच्च',
        priority_urgent: 'अति आवश्यक',
        err_email: 'अमान्य ईमेल प्रारूप',
        err_phone: 'फोन नंबर ठीक 10 अंकों का होना चाहिए',
        err_text: 'यह खाली या सिर्फ रिक्त स्थान नहीं हो सकता',
        err_required: 'यह जानकारी आवश्यक है',
        err_profile: 'कृपया अपनी प्रोफाइल में त्रुटियों को ठीक करें',
        err_login: 'लॉग इन करने से पहले कृपया त्रुटियों को ठीक करें',
        err_worker: 'कृपया अपनी कर्मचारी प्रोफाइल में त्रुटियों को ठीक करें',
        err_complaint: 'कृपया सभी आवश्यक फ़ील्ड सही ढंग से भरें।',
        btn_signup: 'साइन अप करें',
        btn_create_acc: 'खाता बनाएं',
        signup_name: 'पूरा नाम',
        signup_username: 'यूज़रनेम चुनें',
        signup_email: 'ईमेल पता',
        signup_phone: 'फोन नंबर (10 अंक)',
        signup_password: 'पासवर्ड बनाएं',
        signup_state: 'राज्य चुनें',
        signup_pincode: 'पिनकोड (6 अंक)',
        signup_address: 'पूरा पता',
        gender_male: 'पुरुष',
        gender_female: 'महिला',
        text_already_acc: 'क्या आपके पास पहले से खाता है?',
        btn_login_link: 'लॉगिन',
        help_title: 'सहायता और ट्यूटोरियल',
        help_step1_title: 'शिकायत दर्ज करना',
        help_step1_desc1: '1. "शिकायत दर्ज करें" पर जाएं।',
        help_step1_desc2: '2. संबंधित विभाग चुनें (या खुद टाइप करने के लिए अन्य चुनें)।',
        help_step1_desc3: '3. घटना का स्थान दें। सटीकता के लिए आप "स्वतः पहचानें" बटन का उपयोग कर सकते हैं।',
        help_step1_desc4: '4. टेक्स्ट बॉक्स में समस्या का स्पष्ट वर्णन करें। आप वॉइस इनपुट का भी उपयोग कर सकते हैं।',
        help_step1_desc5: '5. कोई भी सहायक फ़ोटो या वीडियो अपलोड करें।',
        help_step1_desc6: '6. "शिकायत सबमिट करें" पर क्लिक करें।',
        help_step2_title: 'स्थिति को ट्रैक करना',
        help_step2_desc1: '1. "स्थिति ट्रैक करें" पर जाएं।',
        help_step2_desc2: '2. आपको अपनी सभी सबमिट की गई शिकायतों की सूची दिखाई देगी।',
        help_step2_desc3: '3. यह देखने के लिए कि क्या कोई कर्मचारी नियुक्त किया गया है या समस्या हल हो गई है, प्रगति समयरेखा जांचें।',
        help_step2_desc4: '4. एक बार सौंपे जाने के बाद, आपको कर्मचारी का नाम और संपर्क नंबर दिखाई देगा।',
        help_step3_title: 'सहायता से संपर्क करना',
        help_step3_desc1: '1. "स्थिति ट्रैक करें" टैब के अंदर, किसी भी सक्रिय शिकायत पर "Chat" बटन पर क्लिक करें।',
        help_step3_desc2: '2. अपनी समस्या के संबंध में व्यवस्थापक को वास्तविक समय में संदेश भेजें।',
        help_step3_desc3: '3. व्यवस्थापक द्वारा उत्तर दिए जाने पर आपको सूचनाएं प्राप्त होंगी।',
        help_step3_desc4: '4. तत्काल समस्याओं के लिए, चैट में अपनी आपात स्थिति स्पष्ट रूप से बताएं।'
    },
    'ml': {
        login_title: 'പോർട്ടലിലേക്ക് സ്വാഗതം',
        login_sub: 'സർക്കാർ പരാതി പരിഹാര സംവിധാനം',
        user_role: 'ഉപയോക്താവ്', admin_role: 'അഡ്മിൻ', worker_role: 'തൊഴിലാളി', btn_login: 'സുരക്ഷിത ലോഗിൻ',
        nav_submit: 'പരാതി നൽകുക', nav_track: 'സ്റ്റാറ്റസ് പരിശോധിക്കുക', nav_profile: 'പ്രൊഫൈൽ', nav_help: 'സഹായം',
        nav_overview: 'അവലോകനം',
        title_submit: 'ഒരു പരാതി രജിസ്റ്റർ ചെയ്യുക',
        select_dept: 'വകുപ്പ് തിരഞ്ഞെടുക്കുക', dept_pw: 'പൊതുമരാമത്ത് വകുപ്പ്', dept_water: 'ജലവകുപ്പ്', dept_elec: 'വൈദ്യുതി വകുപ്പ്', dept_muni: 'മുനിസിപ്പൽ വകുപ്പ്', dept_police: 'പോലീസ് വകുപ്പ്', dept_other: 'മറ്റുള്ളവ',
        enter_loc: 'സ്ഥലം നൽകുക', desc_issue: 'പ്രശ്നം വിശദീകരിക്കുക... (ഉദാഹരണത്തിന്, തെരുവ് വിളക്ക് തകർന്നു)', mark_emergency: 'അടിയന്തര / നിർണായക പ്രശ്നമായി അടയാളപ്പെടുത്തുക', btn_submit: 'പരാതി സമർപ്പിക്കുക',
        title_track: 'നിങ്ങളുടെ പരാതികൾ ട്രാക്ക് ചെയ്യുക', search_track: 'പരാതി ഐഡി നൽകുക (ഉദാ: CMP-2026-0001)', btn_track: 'ട്രാക്ക്',
        title_profile: 'പ്രൊഫൈൽ വിവരങ്ങൾ', btn_save_prof: 'പ്രൊഫൈൽ സംരക്ഷിക്കുക',
        profile_name: 'പൂർണ്ണ നാമം', profile_phone: 'ഫോൺ നമ്പർ', profile_email: 'ഇമെയിൽ വിലാസം', profile_address: 'താമസ വിലാസം',
        timeline_submitted: 'സമർപ്പിച്ചു', timeline_assigned: 'ചുമതലപ്പെടുത്തി', timeline_pending_action: 'നടപടി തീർപ്പാക്കിയിട്ടില്ല', timeline_in_progress: 'പുരോഗമിക്കുന്നു', timeline_working: 'പരിഹാരത്തിനായി പ്രവർത്തിക്കുന്നു', timeline_resolved: 'പരിഹരിച്ചു', timeline_closed: 'അടച്ചു', lbl_not_provided: 'നൽകിയിട്ടില്ല', lbl_admin_reply: 'അഡ്മിൻ മറുപടി ഫോട്ടോ:',
        status_pending: 'തീർപ്പാക്കാത്തത്', status_assigned: 'ചുമതലപ്പെടുത്തി', status_progress: 'പുരോഗമിക്കുന്നു', status_resolved: 'പരിഹരിച്ചു', status_rejected: 'നിരസിച്ചു',
        priority_high: 'ഉയർന്നത്', priority_medium: 'ഇടത്തരം',
        admin_overview: 'അവലോകനം', admin_archive: 'ആർക്കൈവ്', admin_stat_total: 'ആകെ', admin_stat_pending: 'തീർപ്പാക്കാത്തത്', admin_stat_resolved: 'പരിഹരിച്ചു', admin_stat_critical: 'ഗുരുതരം',
        msg_profile_req: 'പരാതികൾ സമർപ്പിക്കുന്നതിന് മുമ്പ് നിങ്ങളുടെ പ്രൊഫൈൽ പൂർത്തിയാക്കുക.',
        msg_invalid_complaint: 'അസാധുവായ പരാതി കണ്ടെത്തി. അർത്ഥവത്തായ ഒരു പ്രശ്നം നൽകുക (ഉദാ: റോഡ്, ജലം, വൈദ്യുതി).',
        msg_media_req: 'കുറഞ്ഞത് ഒരു ഫോട്ടോയോ വീഡിയോയോ തെളിവായി അറ്റാച്ചുചെയ്യുക.',
        btn_delete: 'ഇല്ലാതാക്കുക',
        assigned_worker: 'ചുമതലപ്പെടുത്തിയ തൊഴിലാളി:',
        worker_title: 'ചുമതലപ്പെടുത്തിയ ജോലികൾ',
        worker_stat_completed: 'പൂർത്തിയാക്കിയ ജോലികൾ',
        nav_worker_tasks: 'എന്റെ ജോലികൾ',
        login_username: 'ഉപയോക്തൃനാമം',
        login_password: 'പാസ്‌വേഡ്',
        login_remember: 'എന്നെ ഓർക്കുക',
        login_forgot: 'പാസ്‌വേഡ് മറന്നോ?',
        lbl_image: 'ചിത്രം',
        lbl_no_image: 'ചിത്രമില്ല',
        lbl_video: 'വീഡിയോ',
        lbl_no_video: 'വീഡിയോ ഇല്ല',
        lbl_pinpoint: 'സംഭവ സ്ഥലം കൃത്യമായി അടയാളപ്പെടുത്തുക',
        lbl_auto_detect: 'സ്വയം കണ്ടെത്തുക',
        nav_map_view: 'മാപ്പ് കാഴ്ച',
        nav_archive: 'ആർക്കൈവ്',
        admin_map_title: 'ഗ്ലോബൽ മാപ്പ് കാഴ്ച',
        admin_archive_title: 'പരാതി ആർക്കൈവ്',
        admin_archive_desc: 'പരിഹരിച്ചതോ നിരസിച്ചതോ ആയ മുൻ പരാതികൾ.',
        stat_total: 'ആകെ',
        stat_pending: 'തീർപ്പാക്കാത്തത്',
        stat_resolved: 'പരിഹരിച്ചു',
        stat_critical: 'ഗുരുതരം',
        modal_title: 'പരാതി വിവരങ്ങൾ',
        modal_user_info: 'ഉപയോക്തൃ വിവരം',
        modal_desc: 'വിവരണം',
        modal_ai: 'AI വിശകലനം',
        modal_sla: 'SLA ടൈമർ',
        modal_assign: 'തൊഴിലാളിയെ നിയോഗിക്കുക',
        modal_worker_ph: 'തൊഴിലാളിയുടെ പേര് നൽകുക...',
        modal_update_status: 'സ്റ്റാറ്റസ് അപ്ഡേറ്റ് ചെയ്യുക',
        modal_attach_photo: 'ഫോട്ടോ മറുപടി അറ്റാച്ചുചെയ്യുക (ഉപയോക്താവിന്)',
        modal_save: 'മാറ്റങ്ങൾ സംരക്ഷിക്കുക',
        chat_title: 'ഓറ അസിസ്റ്റന്റ്',
        chat_welcome: 'നമസ്കാരം! ഞാൻ ഓറ ആണ്. ഇന്ന് ഒരു പരാതി ഫയൽ ചെയ്യാൻ ഞാൻ നിങ്ങളെ എങ്ങനെ സഹായിക്കും?',
        chat_ph: 'ഒരു സന്ദേശം ടൈപ്പ് ചെയ്യുക...',
        msg_no_id_match: 'ആ ഐഡിയിൽ പരാതികളൊന്നും കണ്ടെത്തിയില്ല.',
        msg_no_complaints: 'നിങ്ങൾക്ക് പരാതികളൊന്നുമില്ല.',
        msg_no_active: 'ഫിൽട്ടറുകളുമായി പൊരുത്തപ്പെടുന്ന സജീവ പരാതികളില്ല.',
        msg_no_archived: 'ആർക്കൈവ് ചെയ്ത പരാതികളൊന്നും കണ്ടെത്തിയില്ല.',
        select_priority: 'മുൻഗണന തിരഞ്ഞെടുക്കുക',
        priority_low: 'കുറഞ്ഞത്',
        priority_high: 'ഉയർന്നത്',
        priority_urgent: 'അടിയന്തരമായത്',
        err_email: 'അസാധുവായ ഇമെയിൽ ഫോർമാറ്റ്',
        err_phone: 'ഫോൺ നമ്പറിൽ കൃത്യം 10 അക്കങ്ങൾ ഉണ്ടായിരിക്കണം',
        err_text: 'ഫീൽഡ് ശൂന്യമായിരിക്കാൻ പാടില്ല',
        err_required: 'ഈ ഫീൽഡ് നിർബന്ധമാണ്',
        err_profile: 'ദയവായി നിങ്ങളുടെ പ്രൊഫൈലിലെ പിശകുകൾ പരിഹരിക്കുക',
        err_login: 'ലോഗിൻ ചെയ്യുന്നതിന് മുമ്പ് ദയവായി പിശകുകൾ പരിഹരിക്കുക',
        err_worker: 'ദയവായി നിങ്ങളുടെ വർക്കർ പ്രൊഫൈലിലെ പിശകുകൾ പരിഹരിക്കുക',
        err_complaint: 'ആവശ്യമായ എല്ലാ ഫീൽഡുകളും കൃത്യമായി പൂരിപ്പിക്കുക.',
        btn_signup: 'സൈൻ അപ്പ്',
        btn_create_acc: 'അക്കൗണ്ട് സൃഷ്ടിക്കുക',
        signup_name: 'പൂർണ്ണ നാമം',
        signup_username: 'ഉപയോക്തൃനാമം തിരഞ്ഞെടുക്കുക',
        signup_email: 'ഇമെയിൽ വിലാസം',
        signup_phone: 'ഫോൺ നമ്പർ (10 അക്കങ്ങൾ)',
        signup_password: 'പാസ്‌വേഡ് സൃഷ്ടിക്കുക',
        signup_state: 'സംസ്ഥാനം തിരഞ്ഞെടുക്കുക',
        signup_pincode: 'പിൻകോഡ് (6 അക്കങ്ങൾ)',
        signup_address: 'പൂർണ്ണ വിലാസം',
        gender_male: 'പുരുഷൻ',
        gender_female: 'സ്ത്രീ',
        text_already_acc: 'ഇതിനകം ഒരു അക്കൗണ്ട് ഉണ്ടോ?',
        btn_login_link: 'ലോഗിൻ',
        help_title: 'സഹായവും ട്യൂട്ടോറിയലുകളും',
        help_step1_title: 'ഒരു പരാതി രജിസ്റ്റർ ചെയ്യുന്നു',
        help_step1_desc1: '1. "പരാതി നൽകുക" എന്നതിലേക്ക് പോകുക.',
        help_step1_desc2: '2. ബന്ധപ്പെട്ട വകുപ്പ് തിരഞ്ഞെടുക്കുക (അല്ലെങ്കിൽ നിങ്ങളുടേത് ടൈപ്പ് ചെയ്യാൻ മറ്റുള്ളവ തിരഞ്ഞെടുക്കുക).',
        help_step1_desc3: '3. സംഭവത്തിന്റെ സ്ഥലം നൽകുക. കൃത്യതയ്ക്കായി നിങ്ങൾക്ക് "സ്വയം കണ്ടെത്തുക" ബട്ടൺ ഉപയോഗിക്കാം.',
        help_step1_desc4: '4. ടെക്സ്റ്റ് ബോക്സിൽ പ്രശ്നം വ്യക്തമായി വിവരിക്കുക. നിങ്ങൾക്ക് വോയ്‌സ് ഇൻപുട്ടും ഉപയോഗിക്കാം.',
        help_step1_desc5: '5. എന്തെങ്കിലും ഫോട്ടോകളോ വീഡിയോകളോ അപ്‌ലോഡ് ചെയ്യുക.',
        help_step1_desc6: '6. "പരാതി സമർപ്പിക്കുക" ക്ലിക്ക് ചെയ്യുക.',
        help_step2_title: 'സ്റ്റാറ്റസ് ട്രാക്ക് ചെയ്യുന്നു',
        help_step2_desc1: '1. "സ്റ്റാറ്റസ് പരിശോധിക്കുക" എന്നതിലേക്ക് പോകുക.',
        help_step2_desc2: '2. നിങ്ങൾ സമർപ്പിച്ച എല്ലാ പരാതികളുടെയും ഒരു ലിസ്റ്റ് നിങ്ങൾ കാണും.',
        help_step2_desc3: '3. പുരോഗതിയുടെ സമയരേഖ പരിശോധിക്കുക.',
        help_step2_desc4: '4. ചുമതലപ്പെടുത്തിയ ശേഷം, തൊഴിലാളിയുടെ പേരും ബന്ധപ്പെടേണ്ട നമ്പറും നിങ്ങൾ കാണും.',
        help_step3_title: 'പിന്തുണയുമായി ബന്ധപ്പെടുന്നു',
        help_step3_desc1: '1. ഏതെങ്കിലും സജീവ പരാതിയിൽ "Chat" ബട്ടൺ ക്ലിക്ക് ചെയ്യുക.',
        help_step3_desc2: '2. നിങ്ങളുടെ പ്രശ്നത്തെക്കുറിച്ച് അഡ്മിന് തത്സമയ സന്ദേശങ്ങൾ അയയ്ക്കുക.',
        help_step3_desc3: '3. അഡ്മിൻ മറുപടി നൽകുമ്പോൾ നിങ്ങൾക്ക് അറിയിപ്പുകൾ ലഭിക്കും.',
        help_step3_desc4: '4. അടിയന്തര പ്രശ്നങ്ങൾക്ക്, ചാറ്റിൽ നിങ്ങളുടെ അടിയന്തരാവസ്ഥ വ്യക്തമായി പ്രസ്താവിക്കുക.'
    },
    'kn': {
        login_title: 'ಪೋರ್ಟಲ್‌ಗೆ ಸುಸ್ವಾಗತ',
        login_sub: 'ಸರ್ಕಾರಿ ಕುಂದುಕೊರತೆ ನಿರ್ವಹಣೆ',
        user_role: 'ಬಳಕೆದಾರ', admin_role: 'ನಿರ್ವಾಹಕ', worker_role: 'ಕೆಲಸಗಾರ', btn_login: 'ಸುರಕ್ಷಿತ ಲಾಗಿನ್',
        nav_submit: 'ದೂರು ಸಲ್ಲಿಸಿ', nav_track: 'ಸ್ಥಿತಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ', nav_profile: 'ಪ್ರೊಫೈಲ್', nav_help: 'ಸಹಾಯ',
        nav_overview: 'ಅವಲೋಕನ',
        title_submit: 'ದೂರನ್ನು ನೋಂದಾಯಿಸಿ',
        select_dept: 'ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ', dept_pw: 'ಲೋಕೋಪಯೋಗಿ ಇಲಾಖೆ', dept_water: 'ಜಲ ಇಲಾಖೆ', dept_elec: 'ವಿದ್ಯುತ್ ಇಲಾಖೆ', dept_muni: 'ಪಾಲಿಕೆ ಇಲಾಖೆ', dept_police: 'ಪೊಲೀಸ್ ಇಲಾಖೆ', dept_other: 'ಇತರೆ',
        enter_loc: 'ಸ್ಥಳವನ್ನು ನಮೂದಿಸಿ', desc_issue: 'ಸಮಸ್ಯೆಯನ್ನು ವಿವರಿಸಿ... (ಉದಾಹರಣೆಗೆ, ಬೀದಿ ದೀಪ ಮುರಿದಿದೆ)', mark_emergency: 'ತುರ್ತು / ನಿರ್ಣಾಯಕ ಸಮಸ್ಯೆ ಎಂದು ಗುರುತಿಸಿ', btn_submit: 'ದೂರು ಸಲ್ಲಿಸಿ',
        title_track: 'ನಿಮ್ಮ ದೂರುಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ', search_track: 'ದೂರು ಐಡಿ ನಮೂದಿಸಿ (ಉದಾ: CMP-2026-0001)', btn_track: 'ಟ್ರ್ಯಾಕ್',
        title_profile: 'ಪ್ರೊಫೈಲ್ ವಿವರಗಳು', btn_save_prof: 'ಪ್ರೊಫೈಲ್ ಉಳಿಸಿ',
        profile_name: 'ಪೂರ್ಣ ಹೆಸರು', profile_phone: 'ದೂರವಾಣಿ ಸಂಖ್ಯೆ', profile_email: 'ಇಮೇಲ್ ವಿಳಾಸ', profile_address: 'ವಸತಿ ವಿಳಾಸ',
        timeline_submitted: 'ಸಲ್ಲಿಸಲಾಗಿದೆ', timeline_assigned: 'ನಿಯೋಜಿಸಲಾಗಿದೆ', timeline_pending_action: 'ಕ್ರಮ ಬಾಕಿ ಇದೆ', timeline_in_progress: 'ಪ್ರಗತಿಯಲ್ಲಿದೆ', timeline_working: 'ಪರಿಹಾರಕ್ಕಾಗಿ ಕಾರ್ಯನಿರ್ವಹಿಸಲಾಗುತ್ತಿದೆ', timeline_resolved: 'ಬಗೆಹರಿಸಲಾಗಿದೆ', timeline_closed: 'ಮುಚ್ಚಲಾಗಿದೆ', lbl_not_provided: 'ಒದಗಿಸಿಲ್ಲ', lbl_admin_reply: 'ನಿರ್ವಾಹಕರ ಪ್ರತ್ಯುತ್ತರ ಫೋಟೋ:',
        status_pending: 'ಬಾಕಿ ಇದೆ', status_assigned: 'ನಿಯೋಜಿಸಲಾಗಿದೆ', status_progress: 'ಪ್ರಗತಿಯಲ್ಲಿದೆ', status_resolved: 'ಬಗೆಹರಿಸಲಾಗಿದೆ', status_rejected: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ',
        priority_high: 'ಹೆಚ್ಚು', priority_medium: 'ಮಧ್ಯಮ',
        admin_overview: 'ಅವಲೋಕನ', admin_archive: 'ಆರ್ಕೈವ್', admin_stat_total: 'ಒಟ್ಟು', admin_stat_pending: 'ಬಾಕಿ ಇದೆ', admin_stat_resolved: 'ಬಗೆಹರಿಸಲಾಗಿದೆ', admin_stat_critical: 'ನಿರ್ಣಾಯಕ',
        msg_profile_req: 'ದೂರುಗಳನ್ನು ಸಲ್ಲಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಅನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ.',
        msg_invalid_complaint: 'ಅಮಾನ್ಯ ದೂರು ಪತ್ತೆಯಾಗಿದೆ. ದಯವಿಟ್ಟು ಅರ್ಥಪೂರ್ಣ ಸಮಸ್ಯೆಯನ್ನು ನಮೂದಿಸಿ (ಉದಾ: ರಸ್ತೆ, ನೀರು, ವಿದ್ಯುತ್).',
        msg_media_req: 'ದಯವಿಟ್ಟು ಕನಿಷ್ಠ ಒಂದು ಫೋಟೋ ಅಥವಾ ವೀಡಿಯೊ ಸಾಕ್ಷ್ಯವನ್ನು ಲಗತ್ತಿಸಿ.',
        btn_delete: 'ಅಳಿಸು',
        assigned_worker: 'ನಿಯೋಜಿತ ಕೆಲಸಗಾರ:',
        worker_title: 'ನಿಯೋಜಿತ ಕಾರ್ಯಗಳು',
        worker_stat_completed: 'ಪೂರ್ಣಗೊಂಡ ಕಾರ್ಯಗಳು',
        nav_worker_tasks: 'ನನ್ನ ಕಾರ್ಯಗಳು',
        login_username: 'ಬಳಕೆದಾರಹೆಸರು',
        login_password: 'ಪಾಸ್‌ವರ್ಡ್',
        login_remember: 'ನನ್ನನ್ನು ನೆನಪಿನಲ್ಲಿಡು',
        login_forgot: 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?',
        lbl_image: 'ಚಿತ್ರ',
        lbl_no_image: 'ಚಿತ್ರವಿಲ್ಲ',
        lbl_video: 'ವೀಡಿಯೊ',
        lbl_no_video: 'ವೀಡಿಯೊ ಇಲ್ಲ',
        lbl_pinpoint: 'ಘಟನೆಯ ಸ್ಥಳವನ್ನು ಪಿನ್‌ಪಾಯಿಂಟ್ ಮಾಡಿ',
        lbl_auto_detect: 'ಸ್ವಯಂ ಪತ್ತೆ',
        nav_map_view: 'ನಕ್ಷೆ ವೀಕ್ಷಣೆ',
        nav_archive: 'ಆರ್ಕೈವ್',
        admin_map_title: 'ಜಾಗತಿಕ ನಕ್ಷೆ ವೀಕ್ಷಣೆ',
        admin_archive_title: 'ದೂರು ಆರ್ಕೈವ್',
        admin_archive_desc: 'ಬಗೆಹರಿಸಲಾದ ಅಥವಾ ತಿರಸ್ಕರಿಸಲಾದ ಹಿಂದಿನ ದೂರುಗಳು.',
        stat_total: 'ಒಟ್ಟು',
        stat_pending: 'ಬಾಕಿ ಇದೆ',
        stat_resolved: 'ಬಗೆಹರಿಸಲಾಗಿದೆ',
        stat_critical: 'ನಿರ್ಣಾಯಕ',
        modal_title: 'ದೂರು ವಿವರಗಳು',
        modal_user_info: 'ಬಳಕೆದಾರರ ಮಾಹಿತಿ',
        modal_desc: 'ವಿವರಣೆ',
        modal_ai: 'AI ವಿಶ್ಲೇಷಣೆ',
        modal_sla: 'SLA ಟೈಮರ್',
        modal_assign: 'ಕೆಲಸಗಾರನನ್ನು ನಿಯೋಜಿಸಿ',
        modal_worker_ph: 'ಕೆಲಸಗಾರನ ಹೆಸರನ್ನು ನಮೂದಿಸಿ...',
        modal_update_status: 'ಸ್ಥಿತಿ ನವೀಕರಿಸಿ',
        modal_attach_photo: 'ಫೋಟೋ ಪ್ರತ್ಯುತ್ತರವನ್ನು ಲಗತ್ತಿಸಿ (ಬಳಕೆದಾರರಿಗೆ)',
        modal_save: 'ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ',
        chat_title: 'ಆರಾ ಸಹಾಯಕ',
        chat_welcome: 'ನಮಸ್ಕಾರ! ನಾನು ಆರಾ. ಇಂದು ದೂರು ದಾಖಲಿಸಲು ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ?',
        chat_ph: 'ಸಂದೇಶವನ್ನು ಟೈಪ್ ಮಾಡಿ...',
        msg_no_id_match: 'ಆ ಐಡಿಯೊಂದಿಗೆ ಯಾವುದೇ ದೂರು ಕಂಡುಬಂದಿಲ್ಲ.',
        msg_no_complaints: 'ನಿಮಗೆ ಯಾವುದೇ ದೂರುಗಳಿಲ್ಲ.',
        msg_no_active: 'ಫಿಲ್ಟರ್‌ಗಳಿಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಯಾವುದೇ ಸಕ್ರಿಯ ದೂರುಗಳಿಲ್ಲ.',
        msg_no_archived: 'ಯಾವುದೇ ಆರ್ಕೈವ್ ಮಾಡಿದ ದೂರುಗಳು ಕಂಡುಬಂದಿಲ್ಲ.',
        select_priority: 'ಆದ್ಯತೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
        priority_low: 'ಕಡಿಮೆ',
        priority_high: 'ಹೆಚ್ಚು',
        priority_urgent: 'ತುರ್ತು',
        err_email: 'ಅಮಾನ್ಯ ಇಮೇಲ್ ಸ್ವರೂಪ',
        err_phone: 'ದೂರವಾಣಿ ಸಂಖ್ಯೆ ನಿಖರವಾಗಿ 10 ಅಂಕೆಗಳಿರಬೇಕು',
        err_text: 'ಕ್ಷೇತ್ರವು ಖಾಲಿಯಾಗಿರಬಾರದು',
        err_required: 'ಈ ಕ್ಷೇತ್ರ ಕಡ್ಡಾಯವಾಗಿದೆ',
        err_profile: 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪ್ರೊಫೈಲ್‌ನಲ್ಲಿರುವ ದೋಷಗಳನ್ನು ಸರಿಪಡಿಸಿ',
        err_login: 'ಲಾಗಿನ್ ಮಾಡುವ ಮೊದಲು ದಯವಿಟ್ಟು ದೋಷಗಳನ್ನು ಸರಿಪಡಿಸಿ',
        err_worker: 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೆಲಸಗಾರರ ಪ್ರೊಫೈಲ್‌ನಲ್ಲಿರುವ ದೋಷಗಳನ್ನು ಸರಿಪಡಿಸಿ',
        err_complaint: 'ದಯವಿಟ್ಟು ಎಲ್ಲಾ ಅಗತ್ಯ ಕ್ಷೇತ್ರಗಳನ್ನು ಸರಿಯಾಗಿ ಭರ್ತಿ ಮಾಡಿ.',
        btn_signup: 'ಸೈನ್ ಅಪ್',
        btn_create_acc: 'ಖಾತೆ ರಚಿಸಿ',
        signup_name: 'ಪೂರ್ಣ ಹೆಸರು',
        signup_username: 'ಬಳಕೆದಾರಹೆಸರನ್ನು ಆಯ್ಕೆಮಾಡಿ',
        signup_email: 'ಇಮೇಲ್ ವಿಳಾಸ',
        signup_phone: 'ದೂರವಾಣಿ ಸಂಖ್ಯೆ (10 ಅಂಕೆಗಳು)',
        signup_password: 'ಪಾಸ್‌ವರ್ಡ್ ರಚಿಸಿ',
        signup_state: 'ರಾಜ್ಯವನ್ನು ಆಯ್ಕೆಮಾಡಿ',
        signup_pincode: 'ಪಿನ್‌ಕೋಡ್ (6 ಅಂಕೆಗಳು)',
        signup_address: 'ಪೂರ್ಣ ವಿಳಾಸ',
        gender_male: 'ಪುರುಷ',
        gender_female: 'ಮಹಿಳೆ',
        text_already_acc: 'ಈಗಾಗಲೇ ಖಾತೆ ಹೊಂದಿದ್ದೀರಾ?',
        btn_login_link: 'ಲಾಗಿನ್',
        help_title: 'ಸಹಾಯ ಮತ್ತು ಟ್ಯುಟೋರಿಯಲ್‌ಗಳು',
        help_step1_title: 'ದೂರನ್ನು ನೋಂದಾಯಿಸುವುದು',
        help_step1_desc1: '1. "ದೂರು ಸಲ್ಲಿಸಿ" ಗೆ ಹೋಗಿ.',
        help_step1_desc2: '2. ಸಂಬಂಧಪಟ್ಟ ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ (ಅಥವಾ ನಿಮ್ಮದೇ ಟೈಪ್ ಮಾಡಲು ಇತರೆ ಆಯ್ಕೆಮಾಡಿ).',
        help_step1_desc3: '3. ಘಟನೆಯ ಸ್ಥಳವನ್ನು ಒದಗಿಸಿ. ನಿಖರತೆಗಾಗಿ ನೀವು "ಸ್ವಯಂ ಪತ್ತೆ" ಬಟನ್ ಬಳಸಬಹುದು.',
        help_step1_desc4: '4. ಪಠ್ಯ ಪೆಟ್ಟಿಗೆಯಲ್ಲಿ ಸಮಸ್ಯೆಯನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ವಿವರಿಸಿ. ನೀವು ಧ್ವನಿ ಇನ್‌ಪುಟ್ ಅನ್ನು ಸಹ ಬಳಸಬಹುದು.',
        help_step1_desc5: '5. ಯಾವುದೇ ಬೆಂಬಲಿಸುವ ಫೋಟೋಗಳು ಅಥವಾ ವೀಡಿಯೊಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
        help_step1_desc6: '6. "ದೂರು ಸಲ್ಲಿಸಿ" ಕ್ಲಿಕ್ ಮಾಡಿ.',
        help_step2_title: 'ಸ್ಥಿತಿಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡುವುದು',
        help_step2_desc1: '1. "ಸ್ಥಿತಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ" ಗೆ ನ್ಯಾವಿಗೇಟ್ ಮಾಡಿ.',
        help_step2_desc2: '2. ನೀವು ಸಲ್ಲಿಸಿದ ಎಲ್ಲಾ ದೂರುಗಳ ಪಟ್ಟಿಯನ್ನು ನೀವು ನೋಡುತ್ತೀರಿ.',
        help_step2_desc3: '3. ಕೆಲಸಗಾರನನ್ನು ನಿಯೋಜಿಸಲಾಗಿದೆಯೇ ಅಥವಾ ಸಮಸ್ಯೆ ಬಗೆಹರಿದಿದೆಯೇ ಎಂದು ನೋಡಲು ಪ್ರಗತಿಯ ಟೈಮ್‌ಲೈನ್ ಅನ್ನು ಪರಿಶೀಲಿಸಿ.',
        help_step2_desc4: '4. ನಿಯೋಜಿಸಿದ ನಂತರ, ನೀವು ಕೆಲಸಗಾರನ ಹೆಸರು ಮತ್ತು ಸಂಪರ್ಕ ಸಂಖ್ಯೆಯನ್ನು ನೋಡುತ್ತೀರಿ.',
        help_step3_title: 'ಬೆಂಬಲವನ್ನು ಸಂಪರ್ಕಿಸುವುದು',
        help_step3_desc1: '1. "ಸ್ಥಿತಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ" ಟ್ಯಾಬ್ ಒಳಗೆ, ಯಾವುದೇ ಸಕ್ರಿಯ ದೂರಿನ ಮೇಲಿನ "Chat" ಬಟನ್ ಕ್ಲಿಕ್ ಮಾಡಿ.',
        help_step3_desc2: '2. ನಿಮ್ಮ ಸಮಸ್ಯೆಗೆ ಸಂಬಂಧಿಸಿದಂತೆ ನಿರ್ವಾಹಕರಿಗೆ ನೈಜ-ಸಮಯದ ಸಂದೇಶಗಳನ್ನು ಕಳುಹಿಸಿ.',
        help_step3_desc3: '3. ನಿರ್ವಾಹಕರು ಪ್ರತ್ಯುತ್ತರ ನೀಡಿದಾಗ ನೀವು ಅಧಿಸೂಚನೆಗಳನ್ನು ಸ್ವೀಕರಿಸುತ್ತೀರಿ.',
        help_step3_desc4: '4. ತುರ್ತು ಸಮಸ್ಯೆಗಳಿಗಾಗಿ, ಚಾಟ್‌ನಲ್ಲಿ ನಿಮ್ಮ ತುರ್ತು ಪರಿಸ್ಥಿತಿಯನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ತಿಳಿಸಿ.'
    }
};

const extraLangs = ['te', 'mr', 'gu', 'bn', 'pa', 'ur', 'or', 'as'];

const extraDicts = {
    'ur': {
        login_title: 'پورٹل میں خوش آمدید', login_sub: 'حکومتی شکایات کا انتظام', user_role: 'صارف', admin_role: 'ایڈمن', worker_role: 'ورکر', btn_login: 'محفوظ لاگ ان',
        nav_submit: 'شکایت درج کریں', nav_track: 'سٹیٹس ٹریک کریں', nav_profile: 'پروفائل', nav_help: 'مدد', nav_overview: 'جائزہ', title_submit: 'شکایت درج کریں',
        select_dept: 'محکمہ منتخب کریں', dept_pw: 'پبلک ورکس', dept_water: 'محکمہ آب', dept_elec: 'محکمہ بجلی', dept_muni: 'محکمہ بلدیات', dept_police: 'محکمہ پولیس', dept_other: 'دیگر',
        enter_loc: 'مقام درج کریں', desc_issue: 'مسئلہ بیان کریں... (جیسے، سٹریٹ لائٹ خراب ہے)', mark_emergency: 'ہنگامی حالت کے طور پر نشان زد کریں', btn_submit: 'شکایت جمع کروائیں',
        title_track: 'اپنی شکایات ٹریک کریں', search_track: 'شکایت کی آئی ڈی درج کریں', btn_track: 'ٹریک کریں', title_profile: 'پروفائل کی تفصیلات', btn_save_prof: 'پروفائل محفوظ کریں',
        profile_name: 'پورا نام', profile_phone: 'فون نمبر', profile_email: 'ای میل ایڈریس', profile_address: 'رہائشی پتہ',
        timeline_submitted: 'جمع کرایا گیا', timeline_assigned: 'کو تفویض کیا گیا', timeline_pending_action: 'کارروائی زیر التوا', timeline_in_progress: 'جاری ہے', timeline_working: 'حل پر کام جاری ہے', timeline_resolved: 'حل ہو گیا', timeline_closed: 'بند', lbl_not_provided: 'فراہم نہیں کیا گیا', lbl_admin_reply: 'ایڈمن کا جواب:',
        status_pending: 'زیر التوا', status_assigned: 'تفویض کردہ', status_progress: 'جاری ہے', status_resolved: 'حل ہو گیا', status_rejected: 'مسترد شدہ',
        priority_high: 'اعلی', priority_medium: 'درمیانی', admin_overview: 'جائزہ', admin_archive: 'آرکائیو', admin_stat_total: 'کل', admin_stat_pending: 'زیر التوا', admin_stat_resolved: 'حل شدہ', admin_stat_critical: 'انتہائی اہم',
        msg_profile_req: 'براہ کرم شکایت جمع کرانے سے پہلے اپنی پروفائل مکمل کریں۔', msg_invalid_complaint: 'غلط شکایت کا پتہ چلا ہے۔ براہ کرم کوئی بامعنی مسئلہ درج کریں۔', msg_media_req: 'براہ کرم کم از کم ایک تصویر یا ویڈیو ثبوت منسلک کریں۔',
        btn_delete: 'حذف کریں', assigned_worker: 'تفویض کردہ ورکر:', worker_title: 'تفویض کردہ کام', worker_stat_completed: 'مکمل کام', nav_worker_tasks: 'میرے کام',
        login_username: 'یوزر نیم', login_password: 'پاس ورڈ', login_remember: 'مجھے یاد رکھیں', login_forgot: 'پاس ورڈ بھول گئے؟',
        lbl_image: 'تصویر', lbl_no_image: 'کوئی تصویر نہیں', lbl_video: 'ویڈیو', lbl_no_video: 'کوئی ویڈیو نہیں', lbl_pinpoint: 'واقعہ کا مقام منتخب کریں', lbl_auto_detect: 'خودکار شناخت',
        nav_map_view: 'نقشہ کا منظر', nav_archive: 'آرکائیو', admin_map_title: 'عالمی نقشہ کا منظر', admin_archive_title: 'شکایات آرکائیو', admin_archive_desc: 'پچھلی شکایات جو حل یا مسترد ہو چکی ہیں۔',
        stat_total: 'کل', stat_pending: 'زیر التوا', stat_resolved: 'حل شدہ', stat_critical: 'انتہائی اہم',
        modal_title: 'شکایت کی تفصیلات', modal_user_info: 'صارف کی معلومات', modal_desc: 'تفصیل', modal_ai: 'اے آئی تجزیہ', modal_sla: 'ایس ایل اے ٹائمر', modal_assign: 'ورکر تفویض کریں', modal_worker_ph: 'ورکر کا نام درج کریں...', modal_update_status: 'سٹیٹس اپ ڈیٹ کریں', modal_attach_photo: 'تصویر منسلک کریں', modal_save: 'تبدیلیاں محفوظ کریں',
        chat_title: 'اورا اسسٹنٹ', chat_welcome: 'ہیلو! میں اورا ہوں۔ میں آج آپ کی شکایت درج کرنے میں کیسے مدد کر سکتی ہوں؟', chat_ph: 'ایک پیغام ٹائپ کریں...',
        msg_no_id_match: 'اس آئی ڈی کے ساتھ کوئی شکایت نہیں ملی۔', msg_no_complaints: 'آپ کی کوئی شکایات نہیں ہیں۔', msg_no_active: 'فلٹرز سے مماثل کوئی فعال شکایت نہیں ملی۔', msg_no_archived: 'کوئی آرکائیو شکایت نہیں ملی۔',
        select_priority: 'ترجیح منتخب کریں', priority_low: 'کم', priority_high: 'اعلی', priority_urgent: 'انتہائی ضروری',
        err_email: 'ای میل کا فارمیٹ غلط ہے', err_phone: 'فون نمبر 10 ہندسوں کا ہونا چاہیے', err_text: 'یہ فیلڈ خالی نہیں ہو سکتا', err_required: 'یہ فیلڈ درکار ہے',
        err_profile: 'براہ کرم پروفائل کی غلطیاں درست کریں', err_login: 'لاگ ان سے پہلے غلطیاں درست کریں', err_worker: 'براہ کرم ورکر پروفائل کی غلطیاں درست کریں', err_complaint: 'براہ کرم تمام درکار فیلڈز درست طریقے سے پُر کریں۔',
        btn_signup: 'سائن اپ', btn_create_acc: 'اکاؤنٹ بنائیں', signup_name: 'پورا نام', signup_username: 'یوزر نیم منتخب کریں', signup_email: 'ای میل ایڈریس', signup_phone: 'فون نمبر', signup_password: 'پاس ورڈ بنائیں', signup_state: 'ریاست منتخب کریں', signup_pincode: 'پِن کوڈ', signup_address: 'پورا پتہ', gender_male: 'مرد', gender_female: 'عورت', text_already_acc: 'کیا آپ کا پہلے سے اکاؤنٹ ہے؟', btn_login_link: 'لاگ ان',
        help_title: 'مدد اور ٹیوٹوریلز', help_step1_title: 'شکایت درج کرنا', help_step1_desc1: '1. "شکایت درج کریں" پر جائیں۔', help_step1_desc2: '2. متعلقہ محکمہ منتخب کریں۔', help_step1_desc3: '3. واقعہ کا مقام فراہم کریں۔', help_step1_desc4: '4. مسئلے کو واضح طور پر بیان کریں۔', help_step1_desc5: '5. تصاویر یا ویڈیوز اپ لوڈ کریں۔', help_step1_desc6: '6. "شکایت جمع کروائیں" پر کلک کریں۔',
        help_step2_title: 'سٹیٹس ٹریک کرنا', help_step2_desc1: '1. "سٹیٹس ٹریک کریں" پر جائیں۔', help_step2_desc2: '2. اپنی جمع کرائی گئی تمام شکایات دیکھیں۔', help_step2_desc3: '3. ٹائم لائن چیک کریں۔', help_step2_desc4: '4. تفویض کردہ ورکر کا نام دیکھیں۔',
        help_step3_title: 'سپورٹ سے رابطہ', help_step3_desc1: '1. چیٹ بٹن پر کلک کریں۔', help_step3_desc2: '2. ایڈمن کو پیغامات بھیجیں۔', help_step3_desc3: '3. جواب موصول ہونے پر نوٹیفکیشن حاصل کریں۔', help_step3_desc4: '4. ہنگامی حالات کے لیے واضح طور پر بتائیں۔'
    },
    'te': {
        login_title: 'పోర్టల్‌కు స్వాగతం', login_sub: 'ప్రభుత్వ ఫిర్యాదుల నిర్వహణ', user_role: 'వినియోగదారు', admin_role: 'అడ్మిన్', worker_role: 'కార్మికుడు', btn_login: 'సురక్షిత లాగిన్',
        nav_submit: 'ఫిర్యాదు సమర్పించండి', nav_track: 'స్థితిని ట్రాక్ చేయండి', nav_profile: 'ప్రొఫైల్', nav_help: 'సహాయం', nav_overview: 'అవలోకనం', title_submit: 'ఫిర్యాదు నమోదు చేయండి',
        select_dept: 'విభాగాన్ని ఎంచుకోండి', dept_pw: 'పబ్లిక్ విభాగం', dept_water: 'నీటి విభాగం', dept_elec: 'విద్యుత్ విభాగం', dept_muni: 'మునిసిపల్ విభాగం', dept_police: 'పోలీస్ విభాగం', dept_other: 'ఇతరం',
        enter_loc: 'స్థానాన్ని నమోదు చేయండి', desc_issue: 'సమస్యను వివరించండి... (ఉదా., వీధి దీపం పనిచేయడం లేదు)', mark_emergency: 'అత్యవసరంగా గుర్తించండి', btn_submit: 'ఫిర్యాదు సమర్పించండి',
        title_track: 'మీ ఫిర్యాదులను ట్రాక్ చేయండి', search_track: 'ఫిర్యాదు ID ని నమోదు చేయండి', btn_track: 'ట్రాక్', title_profile: 'ప్రొఫైల్ వివరాలు', btn_save_prof: 'ప్రొఫైల్‌ను సేవ్ చేయండి',
        profile_name: 'పూర్తి పేరు', profile_phone: 'ఫోన్ నంబర్', profile_email: 'ఇమెయిల్ చిరునామా', profile_address: 'నివాస చిరునామా',
        timeline_submitted: 'సమర్పించబడింది', timeline_assigned: 'కేటాయించబడింది', timeline_pending_action: 'చర్య పెండింగ్‌లో ఉంది', timeline_in_progress: 'పురోగతిలో ఉంది', timeline_working: 'పరిష్కారంపై పని జరుగుతోంది', timeline_resolved: 'పరిష్కరించబడింది', timeline_closed: 'మూసివేయబడింది', lbl_not_provided: 'అందించబడలేదు', lbl_admin_reply: 'అడ్మిన్ ప్రత్యుత్తరం:',
        status_pending: 'పెండింగ్‌లో ఉంది', status_assigned: 'కేటాయించబడింది', status_progress: 'పురోగతిలో ఉంది', status_resolved: 'పరిష్కరించబడింది', status_rejected: 'తిరస్కరించబడింది',
        priority_high: 'అధిక', priority_medium: 'మధ్యస్థ', admin_overview: 'అవలోకనం', admin_archive: 'ఆర్కైవ్', admin_stat_total: 'మొత్తం', admin_stat_pending: 'పెండింగ్', admin_stat_resolved: 'పరిష్కరించబడింది', admin_stat_critical: 'క్లిష్టమైన',
        msg_profile_req: 'దయచేసి ఫిర్యాదులు సమర్పించే ముందు మీ ప్రొఫైల్‌ను పూర్తి చేయండి.', msg_invalid_complaint: 'చెల్లని ఫిర్యాదు. దయచేసి సరైన సమస్యను నమోదు చేయండి.', msg_media_req: 'దయచేసి కనీసం ఒక ఫోటో లేదా వీడియోను జత చేయండి.',
        btn_delete: 'తొలగించు', assigned_worker: 'కేటాయించిన కార్మికుడు:', worker_title: 'కేటాయించిన పనులు', worker_stat_completed: 'పూర్తయిన పనులు', nav_worker_tasks: 'నా పనులు',
        login_username: 'యూజర్‌నేమ్', login_password: 'పాస్‌వర్డ్', login_remember: 'నన్ను గుర్తుంచుకో', login_forgot: 'పాస్‌వర్డ్ మర్చిపోయారా?',
        lbl_image: 'చిత్రం', lbl_no_image: 'చిత్రం లేదు', lbl_video: 'వీడియో', lbl_no_video: 'వీడియో లేదు', lbl_pinpoint: 'సంఘటన స్థలాన్ని గుర్తించండి', lbl_auto_detect: 'స్వయంచాలకంగా గుర్తించు',
        nav_map_view: 'మ్యాప్ వీక్షణ', nav_archive: 'ఆర్కైవ్', admin_map_title: 'గ్లోబల్ మ్యాప్ వీక్షణ', admin_archive_title: 'ఫిర్యాదుల ఆర్కైవ్', admin_archive_desc: 'పరిష్కరించబడిన లేదా తిరస్కరించబడిన గత ఫిర్యాదులు.',
        stat_total: 'మొత్తం', stat_pending: 'పెండింగ్', stat_resolved: 'పరిష్కరించబడింది', stat_critical: 'క్లిష్టమైన',
        modal_title: 'ఫిర్యాదు వివరాలు', modal_user_info: 'వినియోగదారు సమాచారం', modal_desc: 'వివరణ', modal_ai: 'AI విశ్లేషణ', modal_sla: 'SLA టైమర్', modal_assign: 'కార్మికుడిని కేటాయించండి', modal_worker_ph: 'కార్మికుడి పేరు...', modal_update_status: 'స్థితిని నవీకరించండి', modal_attach_photo: 'ఫోటో జత చేయండి', modal_save: 'మార్పులను సేవ్ చేయండి',
        chat_title: 'Aura సహాయకుడు', chat_welcome: 'నమస్కారం! నేను Aura. ఈరోజు నేను మీకు ఎలా సహాయపడగలను?', chat_ph: 'సందేశాన్ని టైప్ చేయండి...',
        msg_no_id_match: 'ఆ ID తో ఎటువంటి ఫిర్యాదు కనుగొనబడలేదు.', msg_no_complaints: 'మీకు ఎటువంటి ఫిర్యాదులు లేవు.', msg_no_active: 'చురుకైన ఫిర్యాదులు లేవు.', msg_no_archived: 'ఆర్కైవ్ చేసిన ఫిర్యాదులు లేవు.',
        select_priority: 'ప్రాధాన్యతను ఎంచుకోండి', priority_low: 'తక్కువ', priority_high: 'అధిక', priority_urgent: 'అత్యవసర',
        err_email: 'ఇమెయిల్ ఫార్మాట్ చెల్లదు', err_phone: 'ఫోన్ నంబర్ సరిగ్గా 10 అంకెలు ఉండాలి', err_text: 'ఫీల్డ్ ఖాళీగా ఉండకూడదు', err_required: 'ఈ ఫీల్డ్ తప్పనిసరి',
        err_profile: 'దయచేసి ప్రొఫైల్ లోపాలను సరిచేయండి', err_login: 'లాగిన్ చేయడానికి ముందు లోపాలను సరిచేయండి', err_worker: 'దయచేసి కార్మికుడి ప్రొఫైల్ లోపాలను సరిచేయండి', err_complaint: 'దయచేసి అన్ని అవసరమైన ఫీల్డ్‌లను సరిగ్గా పూరించండి.',
        btn_signup: 'సైన్ అప్', btn_create_acc: 'ఖాతాను సృష్టించండి', signup_name: 'పూర్తి పేరు', signup_username: 'యూజర్‌నేమ్ ఎంచుకోండి', signup_email: 'ఇమెయిల్ చిరునామా', signup_phone: 'ఫోన్ నంబర్', signup_password: 'పాస్‌వర్డ్ సృష్టించండి', signup_state: 'రాష్ట్రాన్ని ఎంచుకోండి', signup_pincode: 'పిన్‌కోడ్', signup_address: 'పూర్తి చిరునామా', gender_male: 'పురుషుడు', gender_female: 'స్త్రీ', text_already_acc: 'ఇప్పటికే ఖాతా ఉందా?', btn_login_link: 'లాగిన్',
        help_title: 'సహాయం & ట్యుటోరియల్స్', help_step1_title: 'ఫిర్యాదు నమోదు చేయడం', help_step1_desc1: '1. ఫిర్యాదు సమర్పించండి వెళ్ళండి.', help_step1_desc2: '2. విభాగాన్ని ఎంచుకోండి.', help_step1_desc3: '3. స్థానాన్ని అందించండి.', help_step1_desc4: '4. సమస్యను వివరించండి.', help_step1_desc5: '5. ఫోటోలు అప్‌లోడ్ చేయండి.', help_step1_desc6: '6. సమర్పించండి.',
        help_step2_title: 'స్థితిని ట్రాక్ చేయడం', help_step2_desc1: '1. స్థితిని ట్రాక్ చేయండికి వెళ్ళండి.', help_step2_desc2: '2. మీ ఫిర్యాదులను చూడండి.', help_step2_desc3: '3. పురోగతిని తనిఖీ చేయండి.', help_step2_desc4: '4. కార్మికుడి వివరాలు చూడండి.',
        help_step3_title: 'మద్దతు కోసం', help_step3_desc1: '1. చాట్ బటన్ క్లిక్ చేయండి.', help_step3_desc2: '2. అడ్మిన్‌కు సందేశం పంపండి.', help_step3_desc3: '3. నోటిఫికేషన్‌లు పొందండి.', help_step3_desc4: '4. అత్యవసర విషయాలను తెలపండి.'
    },
    'mr': {
        login_title: 'पोर्टलमध्ये आपले स्वागत आहे', login_sub: 'सरकारी तक्रार व्यवस्थापन', user_role: 'वापरकर्ता', admin_role: 'प्रशासक', worker_role: 'कामगार', btn_login: 'सुरक्षित लॉगिन',
        nav_submit: 'तक्रार नोंदवा', nav_track: 'स्थिती ट्रॅक करा', nav_profile: 'प्रोफाइल', nav_help: 'मदत', nav_overview: 'आढावा', title_submit: 'तक्रार नोंदवा',
        select_dept: 'विभाग निवडा', dept_pw: 'सार्वजनिक विभाग', dept_water: 'जल विभाग', dept_elec: 'विद्युत विभाग', dept_muni: 'नगरपालिका विभाग', dept_police: 'पोलीस विभाग', dept_other: 'इतर',
        enter_loc: 'स्थान प्रविष्ट करा', desc_issue: 'समस्येचे वर्णन करा...', mark_emergency: 'आणीबाणी म्हणून चिन्हांकित करा', btn_submit: 'तक्रार सबमिट करा',
        title_track: 'तुमच्या तक्रारी ट्रॅक करा', search_track: 'तक्रार आयडी प्रविष्ट करा', btn_track: 'ट्रॅक', title_profile: 'प्रोफाइल तपशील', btn_save_prof: 'प्रोफाइल जतन करा',
        profile_name: 'पूर्ण नाव', profile_phone: 'फोन नंबर', profile_email: 'ईमेल पत्ता', profile_address: 'निवासी पत्ता',
        timeline_submitted: 'सबमिट केले', timeline_assigned: 'नेमून दिलेले', timeline_pending_action: 'प्रलंबित कृती', timeline_in_progress: 'प्रगतीपथावर', timeline_working: 'कामावर', timeline_resolved: 'निराकरण झाले', timeline_closed: 'बंद', lbl_not_provided: 'दिलेले नाही', lbl_admin_reply: 'प्रशासकाचे उत्तर:',
        status_pending: 'प्रलंबित', status_assigned: 'नेमून दिलेले', status_progress: 'प्रगतीपथावर', status_resolved: 'निराकरण झाले', status_rejected: 'नाकारले',
        priority_high: 'उच्च', priority_medium: 'मध्यम', admin_overview: 'आढावा', admin_archive: 'संग्रह', admin_stat_total: 'एकूण', admin_stat_pending: 'प्रलंबित', admin_stat_resolved: 'निराकरण', admin_stat_critical: 'गंभीर',
        msg_profile_req: 'कृपया तक्रार सबमिट करण्यापूर्वी तुमचे प्रोफाइल पूर्ण करा.', msg_invalid_complaint: 'अवैध तक्रार. कृपया योग्य समस्या प्रविष्ट करा.', msg_media_req: 'कृपया किमान एक फोटो संलग्न करा.',
        btn_delete: 'हटवा', assigned_worker: 'नेमून दिलेला कामगार:', worker_title: 'नेमून दिलेली कामे', worker_stat_completed: 'पूर्ण झालेली कामे', nav_worker_tasks: 'माझी कामे',
        login_username: 'वापरकर्तानाव', login_password: 'पासवर्ड', login_remember: 'मला लक्षात ठेवा', login_forgot: 'पासवर्ड विसरलात?',
        lbl_image: 'प्रतिमा', lbl_no_image: 'प्रतिमा नाही', lbl_video: 'व्हिडिओ', lbl_no_video: 'व्हिडिओ नाही', lbl_pinpoint: 'स्थान निश्चित करा', lbl_auto_detect: 'स्वयंचलित शोध',
        nav_map_view: 'नकाशा दृश्य', nav_archive: 'संग्रह', admin_map_title: 'जागतिक नकाशा दृश्य', admin_archive_title: 'तक्रार संग्रह', admin_archive_desc: 'निराकरण झालेल्या किंवा नाकारलेल्या मागील तक्रारी.',
        stat_total: 'एकूण', stat_pending: 'प्रलंबित', stat_resolved: 'निराकरण', stat_critical: 'गंभीर',
        modal_title: 'तक्रार तपशील', modal_user_info: 'वापरकर्ता माहिती', modal_desc: 'वर्णन', modal_ai: 'AI विश्लेषण', modal_sla: 'SLA टाइमर', modal_assign: 'कामगार नेमा', modal_worker_ph: 'कामगाराचे नाव...', modal_update_status: 'स्थिती अद्यतनित करा', modal_attach_photo: 'फोटो जोडा', modal_save: 'बदल जतन करा',
        chat_title: 'Aura सहाय्यक', chat_welcome: 'नमस्कार! मी Aura आहे. मी तुम्हाला कशी मदत करू शकेन?', chat_ph: 'संदेश टाइप करा...',
        msg_no_id_match: 'त्या आयडीसह कोणतीही तक्रार आढळली नाही.', msg_no_complaints: 'तुमच्या कोणत्याही तक्रारी नाहीत.', msg_no_active: 'कोणत्याही सक्रिय तक्रारी नाहीत.', msg_no_archived: 'कोणत्याही संग्रहित तक्रारी नाहीत.',
        select_priority: 'प्राधान्य निवडा', priority_low: 'कमी', priority_high: 'उच्च', priority_urgent: 'तातडीचे',
        err_email: 'ईमेल स्वरूप अवैध आहे', err_phone: 'फोन नंबर १० अंकी असावा', err_text: 'फील्ड रिक्त असू शकत नाही', err_required: 'हे फील्ड आवश्यक आहे',
        err_profile: 'कृपया प्रोफाइलमधील त्रुटी दुरुस्त करा', err_login: 'लॉग इन करण्यापूर्वी त्रुटी दुरुस्त करा', err_worker: 'कृपया कामगार प्रोफाइलमधील त्रुटी दुरुस्त करा', err_complaint: 'कृपया सर्व आवश्यक फील्ड अचूक भरा.',
        btn_signup: 'साइन अप', btn_create_acc: 'खाते तयार करा', signup_name: 'पूर्ण नाव', signup_username: 'वापरकर्तानाव निवडा', signup_email: 'ईमेल पत्ता', signup_phone: 'फोन नंबर', signup_password: 'पासवर्ड तयार करा', signup_state: 'राज्य निवडा', signup_pincode: 'पिनकोड', signup_address: 'पूर्ण पत्ता', gender_male: 'पुरुष', gender_female: 'स्त्री', text_already_acc: 'आधीपासूनच खाते आहे?', btn_login_link: 'लॉगिन',
        help_title: 'मदत आणि ट्यूटोरियल्स', help_step1_title: 'तक्रार नोंदवणे', help_step1_desc1: 'तक्रार नोंदवा वर जा.', help_step1_desc2: 'विभाग निवडा.', help_step1_desc3: 'स्थान प्रविष्ट करा.', help_step1_desc4: 'समस्येचे वर्णन करा.', help_step1_desc5: 'फोटो अपलोड करा.', help_step1_desc6: 'सबमिट करा.',
        help_step2_title: 'स्थिती ट्रॅक करणे', help_step2_desc1: 'स्थिती ट्रॅक करा वर जा.', help_step2_desc2: 'तक्रारींची यादी पहा.', help_step2_desc3: 'प्रगती तपासा.', help_step2_desc4: 'कामगाराचे नाव पहा.',
        help_step3_title: 'समर्थनाशी संपर्क', help_step3_desc1: 'चॅट बटणावर क्लिक करा.', help_step3_desc2: 'प्रशासकाला संदेश पाठवा.', help_step3_desc3: 'सूचना मिळवा.', help_step3_desc4: 'आणीबाणीसाठी स्पष्ट करा.'
    },
    'gu': {
        login_title: 'પોર્ટલ પર આપનું સ્વાગત છે', login_sub: 'સરકારી ફરિયાદ વ્યવસ્થાપન', user_role: 'વપરાશકર્તા', admin_role: 'એડમિન', worker_role: 'કાર્યકર', btn_login: 'સુરક્ષિત લોગિન',
        nav_submit: 'ફરિયાદ નોંધાવો', nav_track: 'સ્થિતિ ટ્રેક કરો', nav_profile: 'પ્રોફાઇલ', nav_help: 'મદદ', nav_overview: 'ઝાંખી', title_submit: 'ફરિયાદ નોંધાવો',
        select_dept: 'વિભાગ પસંદ કરો', dept_pw: 'જાહેર વિભાગ', dept_water: 'જળ વિભાગ', dept_elec: 'વીજળી વિભાગ', dept_muni: 'મ્યુનિસિપલ વિભાગ', dept_police: 'પોલીસ વિભાગ', dept_other: 'અન્ય',
        enter_loc: 'સ્થાન દાખલ કરો', desc_issue: 'સમસ્યા વર્ણવો...', mark_emergency: 'કટોકટી તરીકે ચિહ્નિત કરો', btn_submit: 'ફરિયાદ સબમિટ કરો',
        title_track: 'તમારી ફરિયાદો ટ્રેક કરો', search_track: 'ફરિયાદ ID દાખલ કરો', btn_track: 'ટ્રેક', title_profile: 'પ્રોફાઇલ વિગતો', btn_save_prof: 'પ્રોફાઇલ સાચવો',
        profile_name: 'પૂરું નામ', profile_phone: 'ફોન નંબર', profile_email: 'ઈમેલ સરનામું', profile_address: 'રહેણાંક સરનામું',
        timeline_submitted: 'સબમિટ કર્યું', timeline_assigned: 'સોંપેલ', timeline_pending_action: 'બાકી ક્રિયા', timeline_in_progress: 'પ્રગતિમાં', timeline_working: 'કામ ચાલુ છે', timeline_resolved: 'ઉકેલાયું', timeline_closed: 'બંધ', lbl_not_provided: 'પ્રદાન કરેલ નથી', lbl_admin_reply: 'એડમિનનો જવાબ:',
        status_pending: 'બાકી', status_assigned: 'સોંપેલ', status_progress: 'પ્રગતિમાં', status_resolved: 'ઉકેલાયું', status_rejected: 'નકારવામાં આવ્યું',
        priority_high: 'ઉચ્ચ', priority_medium: 'મધ્યમ', admin_overview: 'ઝાંખી', admin_archive: 'આર્કાઇવ', admin_stat_total: 'કુલ', admin_stat_pending: 'બાકી', admin_stat_resolved: 'ઉકેલાયેલ', admin_stat_critical: 'જટિલ',
        msg_profile_req: 'કૃપા કરીને ફરિયાદ સબમિટ કરતા પહેલા પ્રોફાઇલ પૂર્ણ કરો.', msg_invalid_complaint: 'અમાન્ય ફરિયાદ. યોગ્ય સમસ્યા દાખલ કરો.', msg_media_req: 'કૃપા કરીને ફોટો જોડો.',
        btn_delete: 'કાઢી નાખો', assigned_worker: 'સોંપેલ કાર્યકર:', worker_title: 'સોંપેલ કાર્યો', worker_stat_completed: 'પૂર્ણ કરેલ કાર્યો', nav_worker_tasks: 'મારા કાર્યો',
        login_username: 'યુઝરનેમ', login_password: 'પાસવર્ડ', login_remember: 'મને યાદ રાખો', login_forgot: 'પાસવર્ડ ભૂલી ગયા છો?',
        lbl_image: 'છબી', lbl_no_image: 'કોઈ છબી નથી', lbl_video: 'વિડિઓ', lbl_no_video: 'કોઈ વિડિઓ નથી', lbl_pinpoint: 'સ્થાન નિર્ધારિત કરો', lbl_auto_detect: 'ઓટો ડિટેક્ટ',
        nav_map_view: 'નકશો જુઓ', nav_archive: 'આર્કાઇવ', admin_map_title: 'વૈશ્વિક નકશો', admin_archive_title: 'ફરિયાદ આર્કાઇવ', admin_archive_desc: 'ભૂતકાળની ફરિયાદો.',
        stat_total: 'કુલ', stat_pending: 'બાકી', stat_resolved: 'ઉકેલાયેલ', stat_critical: 'જટિલ',
        modal_title: 'ફરિયાદ વિગતો', modal_user_info: 'વપરાશકર્તા માહિતી', modal_desc: 'વર્ણન', modal_ai: 'AI વિશ્લેષણ', modal_sla: 'SLA ટાઈમર', modal_assign: 'કાર્યકર સોંપો', modal_worker_ph: 'કાર્યકરનું નામ...', modal_update_status: 'સ્થિતિ અપડેટ કરો', modal_attach_photo: 'ફોટો જોડો', modal_save: 'ફેરફારો સાચવો',
        chat_title: 'Aura સહાયક', chat_welcome: 'નમસ્તે! હું Aura છું. હું તમારી કેવી રીતે મદદ કરી શકું?', chat_ph: 'સંદેશ લખો...',
        msg_no_id_match: 'આ ID સાથે કોઈ ફરિયાદ મળી નથી.', msg_no_complaints: 'કોઈ ફરિયાદો નથી.', msg_no_active: 'કોઈ સક્રિય ફરિયાદો નથી.', msg_no_archived: 'કોઈ આર્કાઇવ ફરિયાદો નથી.',
        select_priority: 'અગ્રતા પસંદ કરો', priority_low: 'ઓછી', priority_high: 'ઉચ્ચ', priority_urgent: 'તાત્કાલિક',
        err_email: 'અમાન્ય ઈમેલ', err_phone: 'ફોન નંબર 10 અંકનો હોવો જોઈએ', err_text: 'ક્ષેત્ર ખાલી ન હોઈ શકે', err_required: 'આ ક્ષેત્ર આવશ્યક છે',
        err_profile: 'પ્રોફાઇલ ભૂલો સુધારો', err_login: 'લોગિન કરતા પહેલા ભૂલો સુધારો', err_worker: 'કાર્યકર પ્રોફાઇલ ભૂલો સુધારો', err_complaint: 'બધા ક્ષેત્રો ભરો.',
        btn_signup: 'સાઇન અપ', btn_create_acc: 'એકાઉન્ટ બનાવો', signup_name: 'પૂરું નામ', signup_username: 'યુઝરનેમ', signup_email: 'ઈમેલ', signup_phone: 'ફોન નંબર', signup_password: 'પાસવર્ડ બનાવો', signup_state: 'રાજ્ય પસંદ કરો', signup_pincode: 'પિનકોડ', signup_address: 'પૂરું સરનામું', gender_male: 'પુરુષ', gender_female: 'સ્ત્રી', text_already_acc: 'પહેલાથી એકાઉન્ટ છે?', btn_login_link: 'લોગિન',
        help_title: 'મદદ અને ટ્યુટોરિયલ્સ', help_step1_title: 'ફરિયાદ નોંધાવવી', help_step1_desc1: 'ફરિયાદ નોંધાવો પર જાઓ.', help_step1_desc2: 'વિભાગ પસંદ કરો.', help_step1_desc3: 'સ્થાન દાખલ કરો.', help_step1_desc4: 'સમસ્યા વર્ણવો.', help_step1_desc5: 'ફોટો અપલોડ કરો.', help_step1_desc6: 'સબમિટ કરો.',
        help_step2_title: 'સ્થિતિ ટ્રેક કરવી', help_step2_desc1: 'સ્થિતિ ટ્રેક કરો પર જાઓ.', help_step2_desc2: 'ફરિયાદો જુઓ.', help_step2_desc3: 'પ્રગતિ તપાસો.', help_step2_desc4: 'કાર્યકરનું નામ જુઓ.',
        help_step3_title: 'સપોર્ટનો સંપર્ક', help_step3_desc1: 'ચેટ પર ક્લિક કરો.', help_step3_desc2: 'એડમિનને સંદેશ મોકલો.', help_step3_desc3: 'સૂચનાઓ મેળવો.', help_step3_desc4: 'કટોકટી માટે સ્પષ્ટ કરો.'
    },
    'bn': {
        login_title: 'পোর্টালে স্বাগতম', login_sub: 'সরকারি অভিযোগ ব্যবস্থাপনা', user_role: 'ব্যবহারকারী', admin_role: 'প্রশাসক', worker_role: 'কর্মী', btn_login: 'সুরক্ষিত লগইন',
        nav_submit: 'অভিযোগ জমা দিন', nav_track: 'অবস্থা ট্র্যাক করুন', nav_profile: 'প্রোফাইল', nav_help: 'সাহায্য', nav_overview: 'ওভারভিউ', title_submit: 'অভিযোগ নিবন্ধন করুন',
        select_dept: 'বিভাগ নির্বাচন করুন', dept_pw: 'পূর্ত বিভাগ', dept_water: 'পানি বিভাগ', dept_elec: 'বিদ্যুৎ বিভাগ', dept_muni: 'পৌরসভা বিভাগ', dept_police: 'পুলিশ বিভাগ', dept_other: 'অন্যান্য',
        enter_loc: 'অবস্থান লিখুন', desc_issue: 'সমস্যা বর্ণনা করুন...', mark_emergency: 'জরুরি হিসেবে চিহ্নিত করুন', btn_submit: 'অভিযোগ জমা দিন',
        title_track: 'আপনার অভিযোগ ট্র্যাক করুন', search_track: 'অভিযোগ আইডি লিখুন', btn_track: 'ট্র্যাক', title_profile: 'প্রোফাইলের বিবরণ', btn_save_prof: 'প্রোফাইল সংরক্ষণ করুন',
        profile_name: 'পুরো নাম', profile_phone: 'ফোন নম্বর', profile_email: 'ইমেল ঠিকানা', profile_address: 'আবাসিক ঠিকানা',
        timeline_submitted: 'জমা দেওয়া হয়েছে', timeline_assigned: 'নির্ধারিত', timeline_pending_action: 'পদক্ষেপ মুলতুবি', timeline_in_progress: 'চলমান', timeline_working: 'কাজ চলছে', timeline_resolved: 'সমাধান হয়েছে', timeline_closed: 'বন্ধ', lbl_not_provided: 'দেওয়া হয়নি', lbl_admin_reply: 'অ্যাডমিনের উত্তর:',
        status_pending: 'মুলতুবি', status_assigned: 'নির্ধারিত', status_progress: 'চলমান', status_resolved: 'সমাধান হয়েছে', status_rejected: 'বাতিল',
        priority_high: 'উচ্চ', priority_medium: 'মাঝারি', admin_overview: 'ওভারভিউ', admin_archive: 'আর্কাইভ', admin_stat_total: 'মোট', admin_stat_pending: 'মুলতুবি', admin_stat_resolved: 'সমাধান', admin_stat_critical: 'গুরুতর',
        msg_profile_req: 'অভিযোগ জমা দেওয়ার আগে প্রোফাইল সম্পূর্ণ করুন।', msg_invalid_complaint: 'অবৈধ অভিযোগ। সঠিক সমস্যা লিখুন।', msg_media_req: 'দয়া করে একটি ছবি সংযুক্ত করুন।',
        btn_delete: 'মুছুন', assigned_worker: 'নির্ধারিত কর্মী:', worker_title: 'নির্ধারিত কাজ', worker_stat_completed: 'সম্পন্ন কাজ', nav_worker_tasks: 'আমার কাজ',
        login_username: 'ব্যবহারকারীর নাম', login_password: 'পাসওয়ার্ড', login_remember: 'আমাকে মনে রাখুন', login_forgot: 'পাসওয়ার্ড ভুলে গেছেন?',
        lbl_image: 'ছবি', lbl_no_image: 'কোনো ছবি নেই', lbl_video: 'ভিডিও', lbl_no_video: 'কোনো ভিডিও নেই', lbl_pinpoint: 'অবস্থান চিহ্নিত করুন', lbl_auto_detect: 'স্বয়ংক্রিয় শনাক্তকরণ',
        nav_map_view: 'ম্যাপ ভিউ', nav_archive: 'আর্কাইভ', admin_map_title: 'গ্লোবাল ম্যাপ', admin_archive_title: 'অভিযোগ আর্কাইভ', admin_archive_desc: 'পূর্ববর্তী অভিযোগ।',
        stat_total: 'মোট', stat_pending: 'মুলতুবি', stat_resolved: 'সমাধান', stat_critical: 'গুরুতর',
        modal_title: 'অভিযোগের বিবরণ', modal_user_info: 'ব্যবহারকারীর তথ্য', modal_desc: 'বিবরণ', modal_ai: 'এআই বিশ্লেষণ', modal_sla: 'এসএলএ টাইমার', modal_assign: 'কর্মী নিয়োগ করুন', modal_worker_ph: 'কর্মীর নাম...', modal_update_status: 'অবস্থা আপডেট করুন', modal_attach_photo: 'ছবি সংযুক্ত করুন', modal_save: 'পরিবর্তন সংরক্ষণ করুন',
        chat_title: 'অরা সহকারী', chat_welcome: 'নমস্কার! আমি অরা। আমি কীভাবে সাহায্য করতে পারি?', chat_ph: 'মেসেজ টাইপ করুন...',
        msg_no_id_match: 'এই আইডির কোনো অভিযোগ পাওয়া যায়নি।', msg_no_complaints: 'আপনার কোনো অভিযোগ নেই।', msg_no_active: 'কোনো সক্রিয় অভিযোগ নেই।', msg_no_archived: 'কোনো আর্কাইভ অভিযোগ নেই।',
        select_priority: 'অগ্রাধিকার নির্বাচন করুন', priority_low: 'নিম্ন', priority_high: 'উচ্চ', priority_urgent: 'জরুরি',
        err_email: 'অবৈধ ইমেল', err_phone: 'ফোন নম্বর ১০ অঙ্কের হতে হবে', err_text: 'ক্ষেত্রটি ফাঁকা থাকতে পারে না', err_required: 'এই ক্ষেত্রটি আবশ্যক',
        err_profile: 'প্রোফাইলের ত্রুটি সংশোধন করুন', err_login: 'লগইন করার আগে ত্রুটি সংশোধন করুন', err_worker: 'কর্মীর প্রোফাইলের ত্রুটি সংশোধন করুন', err_complaint: 'সব ক্ষেত্র পূরণ করুন।',
        btn_signup: 'সাইন আপ', btn_create_acc: 'অ্যাকাউন্ট তৈরি করুন', signup_name: 'পুরো নাম', signup_username: 'ব্যবহারকারীর নাম', signup_email: 'ইমেল', signup_phone: 'ফোন নম্বর', signup_password: 'পাসওয়ার্ড তৈরি করুন', signup_state: 'রাজ্য নির্বাচন করুন', signup_pincode: 'পিনকোড', signup_address: 'পুরো ঠিকানা', gender_male: 'পুরুষ', gender_female: 'মহিলা', text_already_acc: 'ইতিমধ্যে একটি অ্যাকাউন্ট আছে?', btn_login_link: 'লগইন',
        help_title: 'সাহায্য ও টিউটোরিয়াল', help_step1_title: 'অভিযোগ করা', help_step1_desc1: 'অভিযোগ জমা দিন এ যান।', help_step1_desc2: 'বিভাগ নির্বাচন করুন।', help_step1_desc3: 'অবস্থান লিখুন।', help_step1_desc4: 'সমস্যা বর্ণনা করুন।', help_step1_desc5: 'ছবি আপলোড করুন।', help_step1_desc6: 'জমা দিন।',
        help_step2_title: 'অবস্থা ট্র্যাক করা', help_step2_desc1: 'ট্র্যাক করুন এ যান।', help_step2_desc2: 'অভিযোগ দেখুন।', help_step2_desc3: 'অগ্রগতি চেক করুন।', help_step2_desc4: 'কর্মীর নাম দেখুন।',
        help_step3_title: 'সহায়তার সাথে যোগাযোগ', help_step3_desc1: 'চ্যাটে ক্লিক করুন।', help_step3_desc2: 'অ্যাডমিনকে মেসেজ পাঠান।', help_step3_desc3: 'বিজ্ঞপ্তি পান।', help_step3_desc4: 'জরুরির জন্য স্পষ্ট করুন।'
    },
    'pa': {
        login_title: 'ਪੋਰਟਲ ਵਿੱਚ ਤੁਹਾਡਾ ਸੁਆਗਤ ਹੈ', login_sub: 'ਸਰਕਾਰੀ ਸ਼ਿਕਾਇਤ ਪ੍ਰਬੰਧਨ', user_role: 'ਉਪਭੋਗਤਾ', admin_role: 'ਐਡਮਿਨ', worker_role: 'ਵਰਕਰ', btn_login: 'ਸੁਰੱਖਿਅਤ ਲਾਗਇਨ',
        nav_submit: 'ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰੋ', nav_track: 'ਸਥਿਤੀ ਟਰੈਕ ਕਰੋ', nav_profile: 'ਪ੍ਰੋਫਾਈਲ', nav_help: 'ਮਦਦ', nav_overview: 'ਸੰਖੇਪ ਜਾਣਕਾਰੀ', title_submit: 'ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰੋ',
        select_dept: 'ਵਿਭਾਗ ਚੁਣੋ', dept_pw: 'ਪਬਲਿਕ ਵਿਭਾਗ', dept_water: 'ਜਲ ਵਿਭਾਗ', dept_elec: 'ਬਿਜਲੀ ਵਿਭਾਗ', dept_muni: 'ਨਗਰ ਨਿਗਮ', dept_police: 'ਪੁਲਿਸ ਵਿਭਾਗ', dept_other: 'ਹੋਰ',
        enter_loc: 'ਟਿਕਾਣਾ ਦਰਜ ਕਰੋ', desc_issue: 'ਸਮੱਸਿਆ ਦਾ ਵਰਣਨ ਕਰੋ...', mark_emergency: 'ਐਮਰਜੈਂਸੀ ਵਜੋਂ ਨਿਸ਼ਾਨਬੱਧ ਕਰੋ', btn_submit: 'ਸ਼ਿਕਾਇਤ ਜਮ੍ਹਾਂ ਕਰੋ',
        title_track: 'ਆਪਣੀਆਂ ਸ਼ਿਕਾਇਤਾਂ ਟਰੈਕ ਕਰੋ', search_track: 'ਸ਼ਿਕਾਇਤ ਆਈਡੀ ਦਰਜ ਕਰੋ', btn_track: 'ਟਰੈਕ', title_profile: 'ਪ੍ਰੋਫਾਈਲ ਵੇਰਵੇ', btn_save_prof: 'ਪ੍ਰੋਫਾਈਲ ਸੁਰੱਖਿਅਤ ਕਰੋ',
        profile_name: 'ਪੂਰਾ ਨਾਮ', profile_phone: 'ਫੋਨ ਨੰਬਰ', profile_email: 'ਈਮੇਲ ਪਤਾ', profile_address: 'ਰਿਹਾਇਸ਼ੀ ਪਤਾ',
        timeline_submitted: 'ਜਮ੍ਹਾਂ ਕੀਤਾ', timeline_assigned: 'ਨੂੰ ਸੌਂਪਿਆ ਗਿਆ', timeline_pending_action: 'ਕਾਰਵਾਈ ਬਾਕੀ', timeline_in_progress: 'ਚੱਲ ਰਿਹਾ ਹੈ', timeline_working: 'ਕੰਮ ਜਾਰੀ ਹੈ', timeline_resolved: 'ਹੱਲ ਹੋ ਗਿਆ', timeline_closed: 'ਬੰਦ', lbl_not_provided: 'ਮੁਹੱਈਆ ਨਹੀਂ ਕੀਤਾ', lbl_admin_reply: 'ਐਡਮਿਨ ਦਾ ਜਵਾਬ:',
        status_pending: 'ਬਕਾਇਆ', status_assigned: 'ਸੌਂਪਿਆ ਗਿਆ', status_progress: 'ਚੱਲ ਰਿਹਾ ਹੈ', status_resolved: 'ਹੱਲ ਹੋ ਗਿਆ', status_rejected: 'ਰੱਦ ਕੀਤਾ',
        priority_high: 'ਉੱਚ', priority_medium: 'ਮੱਧਮ', admin_overview: 'ਸੰਖੇਪ ਜਾਣਕਾਰੀ', admin_archive: 'ਆਰਕਾਈਵ', admin_stat_total: 'ਕੁੱਲ', admin_stat_pending: 'ਬਕਾਇਆ', admin_stat_resolved: 'ਹੱਲ ਹੋ ਗਿਆ', admin_stat_critical: 'ਗੰਭੀਰ',
        msg_profile_req: 'ਕਿਰਪਾ ਕਰਕੇ ਸ਼ਿਕਾਇਤ ਜਮ੍ਹਾਂ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ ਪ੍ਰੋਫਾਈਲ ਪੂਰਾ ਕਰੋ।', msg_invalid_complaint: 'ਅਵੈਧ ਸ਼ਿਕਾਇਤ। ਕਿਰਪਾ ਕਰਕੇ ਸਹੀ ਸਮੱਸਿਆ ਦਰਜ ਕਰੋ।', msg_media_req: 'ਕਿਰਪਾ ਕਰਕੇ ਫੋਟੋ ਨੱਥੀ ਕਰੋ।',
        btn_delete: 'ਮਿਟਾਓ', assigned_worker: 'ਸੌਂਪਿਆ ਗਿਆ ਵਰਕਰ:', worker_title: 'ਸੌਂਪੇ ਗਏ ਕੰਮ', worker_stat_completed: 'ਪੂਰੇ ਹੋਏ ਕੰਮ', nav_worker_tasks: 'ਮੇਰੇ ਕੰਮ',
        login_username: 'ਯੂਜ਼ਰਨੇਮ', login_password: 'ਪਾਸਵਰਡ', login_remember: 'ਮੈਨੂੰ ਯਾਦ ਰੱਖੋ', login_forgot: 'ਪਾਸਵਰਡ ਭੁੱਲ ਗਏ?',
        lbl_image: 'ਤਸਵੀਰ', lbl_no_image: 'ਕੋਈ ਤਸਵੀਰ ਨਹੀਂ', lbl_video: 'ਵੀਡੀਓ', lbl_no_video: 'ਕੋਈ ਵੀਡੀਓ ਨਹੀਂ', lbl_pinpoint: 'ਸਥਾਨ ਪਿੰਨ ਕਰੋ', lbl_auto_detect: 'ਆਟੋ ਡਿਟੈਕਟ',
        nav_map_view: 'ਨਕਸ਼ਾ ਦ੍ਰਿਸ਼', nav_archive: 'ਆਰਕਾਈਵ', admin_map_title: 'ਗਲੋਬਲ ਨਕਸ਼ਾ', admin_archive_title: 'ਸ਼ਿਕਾਇਤ ਆਰਕਾਈਵ', admin_archive_desc: 'ਪਿਛਲੀਆਂ ਸ਼ਿਕਾਇਤਾਂ।',
        stat_total: 'ਕੁੱਲ', stat_pending: 'ਬਕਾਇਆ', stat_resolved: 'ਹੱਲ ਹੋ ਗਿਆ', stat_critical: 'ਗੰਭੀਰ',
        modal_title: 'ਸ਼ਿਕਾਇਤ ਵੇਰਵੇ', modal_user_info: 'ਉਪਭੋਗਤਾ ਜਾਣਕਾਰੀ', modal_desc: 'ਵਰਣਨ', modal_ai: 'AI ਵਿਸ਼ਲੇਸ਼ਣ', modal_sla: 'SLA ਟਾਈਮਰ', modal_assign: 'ਵਰਕਰ ਸੌਂਪੋ', modal_worker_ph: 'ਵਰਕਰ ਦਾ ਨਾਮ...', modal_update_status: 'ਸਥਿਤੀ ਅੱਪਡੇਟ ਕਰੋ', modal_attach_photo: 'ਫੋਟੋ ਨੱਥੀ ਕਰੋ', modal_save: 'ਬਦਲਾਅ ਸੁਰੱਖਿਅਤ ਕਰੋ',
        chat_title: 'Aura ਸਹਾਇਕ', chat_welcome: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਮੈਂ Aura ਹਾਂ। ਮੈਂ ਕਿਵੇਂ ਮਦਦ ਕਰ ਸਕਦੀ ਹਾਂ?', chat_ph: 'ਸੁਨੇਹਾ ਟਾਈਪ ਕਰੋ...',
        msg_no_id_match: 'ਕੋਈ ਸ਼ਿਕਾਇਤ ਨਹੀਂ ਮਿਲੀ।', msg_no_complaints: 'ਕੋਈ ਸ਼ਿਕਾਇਤਾਂ ਨਹੀਂ ਹਨ।', msg_no_active: 'ਕੋਈ ਸਰਗਰਮ ਸ਼ਿਕਾਇਤਾਂ ਨਹੀਂ ਹਨ।', msg_no_archived: 'ਕੋਈ ਆਰਕਾਈਵ ਸ਼ਿਕਾਇਤਾਂ ਨਹੀਂ ਹਨ।',
        select_priority: 'ਤਰਜੀਹ ਚੁਣੋ', priority_low: 'ਘੱਟ', priority_high: 'ਉੱਚ', priority_urgent: 'ਜ਼ਰੂਰੀ',
        err_email: 'ਅਵੈਧ ਈਮੇਲ', err_phone: 'ਫੋਨ ਨੰਬਰ 10 ਅੰਕਾਂ ਦਾ ਹੋਣਾ ਚਾਹੀਦਾ ਹੈ', err_text: 'ਖੇਤਰ ਖਾਲੀ ਨਹੀਂ ਹੋ ਸਕਦਾ', err_required: 'ਇਹ ਖੇਤਰ ਜ਼ਰੂਰੀ ਹੈ',
        err_profile: 'ਪ੍ਰੋਫਾਈਲ ਗਲਤੀਆਂ ਠੀਕ ਕਰੋ', err_login: 'ਲਾਗਇਨ ਤੋਂ ਪਹਿਲਾਂ ਗਲਤੀਆਂ ਠੀਕ ਕਰੋ', err_worker: 'ਵਰਕਰ ਪ੍ਰੋਫਾਈਲ ਗਲਤੀਆਂ ਠੀਕ ਕਰੋ', err_complaint: 'ਸਾਰੇ ਖੇਤਰ ਭਰੋ।',
        btn_signup: 'ਸਾਈਨ ਅੱਪ', btn_create_acc: 'ਖਾਤਾ ਬਣਾਓ', signup_name: 'ਪੂਰਾ ਨਾਮ', signup_username: 'ਯੂਜ਼ਰਨੇਮ', signup_email: 'ਈਮੇਲ', signup_phone: 'ਫੋਨ ਨੰਬਰ', signup_password: 'ਪਾਸਵਰਡ ਬਣਾਓ', signup_state: 'ਰਾਜ ਚੁਣੋ', signup_pincode: 'ਪਿਨਕੋਡ', signup_address: 'ਪੂਰਾ ਪਤਾ', gender_male: 'ਮਰਦ', gender_female: 'ਔਰਤ', text_already_acc: 'ਕੀ ਤੁਹਾਡਾ ਪਹਿਲਾਂ ਹੀ ਖਾਤਾ ਹੈ?', btn_login_link: 'ਲਾਗਇਨ',
        help_title: 'ਮਦਦ ਅਤੇ ਟਿਊਟੋਰਿਅਲ', help_step1_title: 'ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰਨਾ', help_step1_desc1: 'ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰੋ ਤੇ ਜਾਓ।', help_step1_desc2: 'ਵਿਭਾਗ ਚੁਣੋ।', help_step1_desc3: 'ਟਿਕਾਣਾ ਦਰਜ ਕਰੋ।', help_step1_desc4: 'ਸਮੱਸਿਆ ਦਾ ਵਰਣਨ ਕਰੋ।', help_step1_desc5: 'ਫੋਟੋ ਅੱਪਲੋਡ ਕਰੋ।', help_step1_desc6: 'ਜਮ੍ਹਾਂ ਕਰੋ।',
        help_step2_title: 'ਸਥਿਤੀ ਟਰੈਕ ਕਰਨਾ', help_step2_desc1: 'ਟਰੈਕ ਸਥਿਤੀ ਤੇ ਜਾਓ।', help_step2_desc2: 'ਸ਼ਿਕਾਇਤਾਂ ਦੇਖੋ।', help_step2_desc3: 'ਪ੍ਰਗਤੀ ਦੀ ਜਾਂਚ ਕਰੋ।', help_step2_desc4: 'ਵਰਕਰ ਦਾ ਨਾਮ ਦੇਖੋ।',
        help_step3_title: 'ਸਪੋਰਟ ਨਾਲ ਸੰਪਰਕ', help_step3_desc1: 'ਚੈਟ ਤੇ ਕਲਿੱਕ ਕਰੋ।', help_step3_desc2: 'ਐਡਮਿਨ ਨੂੰ ਸੁਨੇਹਾ ਭੇਜੋ।', help_step3_desc3: 'ਸੂਚਨਾਵਾਂ ਪ੍ਰਾਪਤ ਕਰੋ।', help_step3_desc4: 'ਐਮਰਜੈਂਸੀ ਲਈ ਸਪੱਸ਼ਟ ਕਰੋ.'
    },
    'or': {
        login_title: 'ପୋର୍ଟାଲକୁ ସ୍ୱାଗତ', login_sub: 'ସରକାରୀ ଅଭିଯୋଗ ପରିଚାଳନା', user_role: 'ଉପଯୋଗକର୍ତ୍ତା', admin_role: 'ଆଡମିନ୍', worker_role: 'କର୍ମୀ', btn_login: 'ସୁରକ୍ଷିତ ଲଗଇନ୍',
        nav_submit: 'ଅଭିଯୋଗ ଦାଖଲ କରନ୍ତୁ', nav_track: 'ସ୍ଥିତି ଟ୍ରାକ୍ କରନ୍ତୁ', nav_profile: 'ପ୍ରୋଫାଇଲ୍', nav_help: 'ସାହାଯ୍ୟ', nav_overview: 'ସମୀକ୍ଷା', title_submit: 'ଅଭିଯୋଗ ଦାଖଲ କରନ୍ତୁ',
        select_dept: 'ବିଭାଗ ବାଛନ୍ତୁ', dept_pw: 'ପୂର୍ତ୍ତ ବିଭାଗ', dept_water: 'ଜଳ ବିଭାଗ', dept_elec: 'ବିଦ୍ୟୁତ୍ ବିଭାଗ', dept_muni: 'ପୌରପାଳିକା', dept_police: 'ପୋଲିସ୍ ବିଭାଗ', dept_other: 'ଅନ୍ୟାନ୍ୟ',
        enter_loc: 'ସ୍ଥାନ ପ୍ରବେଶ କରନ୍ତୁ', desc_issue: 'ସମସ୍ୟା ବର୍ଣ୍ଣନା କରନ୍ତୁ...', mark_emergency: 'ଜରୁରୀ ଭାବରେ ଚିହ୍ନିତ କରନ୍ତୁ', btn_submit: 'ଦାଖଲ କରନ୍ତୁ',
        title_track: 'ଟ୍ରାକ୍ କରନ୍ତୁ', search_track: 'ଆଇଡି ପ୍ରବେଶ କରନ୍ତୁ', btn_track: 'ଟ୍ରାକ୍', title_profile: 'ପ୍ରୋଫାଇଲ୍ ବିବରଣୀ', btn_save_prof: 'ସେଭ୍ କରନ୍ତୁ',
        profile_name: 'ପୂରା ନାମ', profile_phone: 'ଫୋନ୍ ନମ୍ବର', profile_email: 'ଇମେଲ୍', profile_address: 'ଠିକଣା',
        timeline_submitted: 'ଦାଖଲ ହୋଇଛି', timeline_assigned: 'ନ୍ୟସ୍ତ ହୋଇଛି', timeline_pending_action: 'ପଦକ୍ଷେପ ବାକି', timeline_in_progress: 'ଚାଲିଛି', timeline_working: 'କାମ ଚାଲିଛି', timeline_resolved: 'ସମାଧାନ ହୋଇଛି', timeline_closed: 'ବନ୍ଦ', lbl_not_provided: 'ଦିଆଯାଇନାହିଁ', lbl_admin_reply: 'ଆଡମିନ୍ ଉତ୍ତର:',
        status_pending: 'ବାକି ଅଛି', status_assigned: 'ନ୍ୟସ୍ତ ହୋଇଛି', status_progress: 'ଚାଲିଛି', status_resolved: 'ସମାଧାନ ହୋଇଛି', status_rejected: 'ପ୍ରତ୍ୟାଖ୍ୟାତ',
        priority_high: 'ଉଚ୍ଚ', priority_medium: 'ମଧ୍ୟମ', admin_overview: 'ସମୀକ୍ଷା', admin_archive: 'ଆର୍କାଇଭ୍', admin_stat_total: 'ମୋଟ', admin_stat_pending: 'ବାକି', admin_stat_resolved: 'ସମାଧାନ ହୋଇଛି', admin_stat_critical: 'ଗୁରୁତର',
        msg_profile_req: 'ଦୟାକରି ପ୍ରୋଫାଇଲ୍ ପୂରଣ କରନ୍ତୁ।', msg_invalid_complaint: 'ଅବୈଧ ଅଭିଯୋଗ।', msg_media_req: 'ଫୋଟୋ ସଂଲଗ୍ନ କରନ୍ତୁ।',
        btn_delete: 'ଡିଲିଟ୍', assigned_worker: 'ନ୍ୟସ୍ତ କର୍ମୀ:', worker_title: 'କାମ', worker_stat_completed: 'ସମ୍ପୂର୍ଣ୍ଣ କାମ', nav_worker_tasks: 'ମୋର କାମ',
        login_username: 'ୟୁଜରନେମ୍', login_password: 'ପାସୱାର୍ଡ', login_remember: 'ମନେ ରଖନ୍ତୁ', login_forgot: 'ପାସୱାର୍ଡ ଭୁଲିଗଲେ?',
        lbl_image: 'ଚିତ୍ର', lbl_no_image: 'ଚିତ୍ର ନାହିଁ', lbl_video: 'ଭିଡିଓ', lbl_no_video: 'ଭିଡିଓ ନାହିଁ', lbl_pinpoint: 'ସ୍ଥାନ ଚିହ୍ନିତ କରନ୍ତୁ', lbl_auto_detect: 'ଅଟୋ ଡିଟେକ୍ଟ',
        nav_map_view: 'ମ୍ୟାପ୍ ଭ୍ୟୁ', nav_archive: 'ଆର୍କାଇଭ୍', admin_map_title: 'ଗ୍ଲୋବାଲ୍ ମ୍ୟାପ୍', admin_archive_title: 'ଅଭିଯୋଗ ଆର୍କାଇଭ୍', admin_archive_desc: 'ପୁରୁଣା ଅଭିଯୋଗ।',
        stat_total: 'ମୋଟ', stat_pending: 'ବାକି', stat_resolved: 'ସମାଧାନ ହୋଇଛି', stat_critical: 'ଗୁରୁତର',
        modal_title: 'ବିବରଣୀ', modal_user_info: 'ୟୁଜର୍ ତଥ୍ୟ', modal_desc: 'ବର୍ଣ୍ଣନା', modal_ai: 'AI ବିଶ୍ଳେଷଣ', modal_sla: 'SLA', modal_assign: 'କର୍ମୀ ନ୍ୟସ୍ତ କରନ୍ତୁ', modal_worker_ph: 'କର୍ମୀ ନାମ...', modal_update_status: 'ସ୍ଥିତି ଅପଡେଟ୍', modal_attach_photo: 'ଫୋଟୋ ସଂଲଗ୍ନ କରନ୍ତୁ', modal_save: 'ସେଭ୍ କରନ୍ତୁ',
        chat_title: 'Aura', chat_welcome: 'ନମସ୍କାର! ମୁଁ କିପରି ସାହାଯ୍ୟ କରିପାରିବି?', chat_ph: 'ମେସେଜ୍ ଲେଖନ୍ତୁ...',
        msg_no_id_match: 'କୌଣସି ଅଭିଯୋଗ ମିଳିଲା ନାହିଁ।', msg_no_complaints: 'ଆପଣଙ୍କର କୌଣସି ଅଭିଯୋଗ ନାହିଁ।', msg_no_active: 'କୌଣସି ସକ୍ରିୟ ଅଭିଯୋଗ ନାହିଁ।', msg_no_archived: 'କୌଣସି ଆର୍କାଇଭ୍ ଅଭିଯୋଗ ନାହିଁ।',
        select_priority: 'ପ୍ରାଥମିକତା', priority_low: 'ନିମ୍ନ', priority_high: 'ଉଚ୍ଚ', priority_urgent: 'ଜରୁରୀ',
        err_email: 'ଅବୈଧ ଇମେଲ୍', err_phone: 'ଫୋନ୍ ନମ୍ବର ୧୦ ଅଙ୍କ ହେବା ଦରକାର', err_text: 'ଖାଲି ରହିପାରିବ ନାହିଁ', err_required: 'ଏହା ଆବଶ୍ୟକ',
        err_profile: 'ପ୍ରୋଫାଇଲ୍ ତ୍ରୁଟି ଠିକ୍ କରନ୍ତୁ', err_login: 'ତ୍ରୁଟି ଠିକ୍ କରନ୍ତୁ', err_worker: 'କର୍ମୀ ପ୍ରୋଫାଇଲ୍ ତ୍ରୁଟି ଠିକ୍ କରନ୍ତୁ', err_complaint: 'ସବୁ ପୂରଣ କରନ୍ତୁ।',
        btn_signup: 'ସାଇନ୍ ଅପ୍', btn_create_acc: 'ଆକାଉଣ୍ଟ୍ ତିଆରି କରନ୍ତୁ', signup_name: 'ପୂରା ନାମ', signup_username: 'ୟୁଜରନେମ୍', signup_email: 'ଇମେଲ୍', signup_phone: 'ଫୋନ୍ ନମ୍ବର', signup_password: 'ପାସୱାର୍ଡ ତିଆରି କରନ୍ତୁ', signup_state: 'ରାଜ୍ୟ', signup_pincode: 'ପିନକୋଡ୍', signup_address: 'ଠିକଣା', gender_male: 'ପୁରୁଷ', gender_female: 'ମହିଳା', text_already_acc: 'ଆକାଉଣ୍ଟ୍ ଅଛି କି?', btn_login_link: 'ଲଗଇନ୍',
        help_title: 'ସାହାଯ୍ୟ', help_step1_title: 'ଅଭିଯୋଗ', help_step1_desc1: 'ଯାଆନ୍ତୁ।', help_step1_desc2: 'ବିଭାଗ ବାଛନ୍ତୁ।', help_step1_desc3: 'ସ୍ଥାନ ଦିଅନ୍ତୁ।', help_step1_desc4: 'ବର୍ଣ୍ଣନା କରନ୍ତୁ।', help_step1_desc5: 'ଫୋଟୋ ଅପଲୋଡ୍ କରନ୍ତୁ।', help_step1_desc6: 'ଦାଖଲ କରନ୍ତୁ।',
        help_step2_title: 'ଟ୍ରାକ୍ କରନ୍ତୁ', help_step2_desc1: 'ଟ୍ରାକ୍ କରନ୍ତୁକୁ ଯାଆନ୍ତୁ।', help_step2_desc2: 'ଅଭିଯୋଗ ଦେଖନ୍ତୁ।', help_step2_desc3: 'ଅଗ୍ରଗତି ଯାଞ୍ଚ କରନ୍ତୁ।', help_step2_desc4: 'କର୍ମୀ ନାମ ଦେଖନ୍ତୁ।',
        help_step3_title: 'ସପୋର୍ଟ', help_step3_desc1: 'ଚାଟ୍ କ୍ଲିକ୍ କରନ୍ତୁ।', help_step3_desc2: 'ମେସେଜ୍ ପଠାନ୍ତୁ।', help_step3_desc3: 'ନୋଟିଫିକେସନ୍ ପାଆନ୍ତୁ।', help_step3_desc4: 'ଜରୁରୀ ପାଇଁ କୁହନ୍ତୁ।'
    },
    'as': {
        login_title: 'পৰ্টেললৈ স্বাগতম', login_sub: 'চৰকাৰী অভিযোগ ব্যৱস্থাপনা', user_role: 'ব্যৱহাৰকাৰী', admin_role: 'প্ৰশাসক', worker_role: 'কৰ্মী', btn_login: 'সুৰক্ষিত লগইন',
        nav_submit: 'অভিযোগ দাখিল কৰক', nav_track: 'স্থিতি ট্ৰেক কৰক', nav_profile: 'প্ৰফাইল', nav_help: 'সহায়', nav_overview: 'অভাৰভিউ', title_submit: 'অভিযোগ পঞ্জীয়ন কৰক',
        select_dept: 'বিভাগ নিৰ্বাচন কৰক', dept_pw: 'গড়কাপ্তানি বিভাগ', dept_water: 'জল বিভাগ', dept_elec: 'বিদ্যুৎ বিভাগ', dept_muni: 'পৌৰ নিগম', dept_police: 'আৰক্ষী বিভাগ', dept_other: 'অন্যান্য',
        enter_loc: 'স্থান দিয়ক', desc_issue: 'সমস্যা বৰ্ণনা কৰক...', mark_emergency: 'জৰুৰী বুলি চিহ্নিত কৰক', btn_submit: 'অভিযোগ দাখিল কৰক',
        title_track: 'আপোনাৰ অভিযোগ ট্ৰেক কৰক', search_track: 'অভিযোগ আইডি দিয়ক', btn_track: 'ট্ৰেক', title_profile: 'প্ৰফাইল বিৱৰণ', btn_save_prof: 'প্ৰফাইল ছেভ কৰক',
        profile_name: 'সম্পূৰ্ণ নাম', profile_phone: 'ফোন নম্বৰ', profile_email: 'ইমেইল ঠিকনা', profile_address: 'আৱাসিক ঠিকনা',
        timeline_submitted: 'দাখিল কৰা হৈছে', timeline_assigned: 'নিযুক্তি দিয়া হৈছে', timeline_pending_action: 'পদক্ষেপ বাকী', timeline_in_progress: 'চলমান', timeline_working: 'কাম চলি আছে', timeline_resolved: 'সমাধান কৰা হৈছে', timeline_closed: 'বন্ধ', lbl_not_provided: 'দিয়া হোৱা নাই', lbl_admin_reply: 'এডমিনৰ উত্তৰ:',
        status_pending: 'বাকী', status_assigned: 'নিযুক্তি দিয়া হৈছে', status_progress: 'চলমান', status_resolved: 'সমাধান কৰা হৈছে', status_rejected: 'নাকচ কৰা হৈছে',
        priority_high: 'উচ্চ', priority_medium: 'মধ্যম', admin_overview: 'অভাৰভিউ', admin_archive: 'আৰ্কাইভ', admin_stat_total: 'মুঠ', admin_stat_pending: 'বাকী', admin_stat_resolved: 'সমাধান', admin_stat_critical: 'গুৰুতৰ',
        msg_profile_req: 'অনুগ্রহ কৰি প্ৰফাইল সম্পূৰ্ণ কৰক।', msg_invalid_complaint: 'অবৈধ অভিযোগ। সঠিক সমস্যা দিয়ক।', msg_media_req: 'ফটো সংলগ্ন কৰক।',
        btn_delete: 'মচি পেলাওক', assigned_worker: 'নিযুক্ত কৰ্মী:', worker_title: 'নিযুক্ত কাম', worker_stat_completed: 'সম্পূৰ্ণ কাম', nav_worker_tasks: 'মোৰ কাম',
        login_username: 'ইউজাৰনেম', login_password: 'পাছৱৰ্ড', login_remember: 'মোক মনত ৰাখক', login_forgot: 'পাছৱৰ্ড পাহৰিলে নেকি?',
        lbl_image: 'ফটো', lbl_no_image: 'ফটো নাই', lbl_video: 'ভিডিঅ’', lbl_no_video: 'ভিডিঅ’ নাই', lbl_pinpoint: 'স্থান চিহ্নিত কৰক', lbl_auto_detect: 'স্বয়ংক্ৰিয় চিনাক্তকৰণ',
        nav_map_view: 'মেপ ভিউ', nav_archive: 'আৰ্কাইভ', admin_map_title: 'গ্ল’বেল মেপ', admin_archive_title: 'অভিযোগ আৰ্কাইভ', admin_archive_desc: 'পূৰ্বৰ অভিযোগ।',
        stat_total: 'মুঠ', stat_pending: 'বাকী', stat_resolved: 'সমাধান', stat_critical: 'গুৰুতৰ',
        modal_title: 'বিৱৰণ', modal_user_info: 'ইউজাৰ তথ্য', modal_desc: 'বৰ্ণনা', modal_ai: 'AI বিশ্লেষণ', modal_sla: 'SLA', modal_assign: 'কৰ্মী নিযুক্তি', modal_worker_ph: 'কৰ্মীৰ নাম...', modal_update_status: 'স্থিতি আপডেট কৰক', modal_attach_photo: 'ফটো সংলগ্ন কৰক', modal_save: 'ছেভ কৰক',
        chat_title: 'অৰা সহায়ক', chat_welcome: 'নমস্কাৰ! মই অৰা। মই কেনেকৈ সহায় কৰিব পাৰোঁ?', chat_ph: 'মেছেজ লিখক...',
        msg_no_id_match: 'কোনো অভিযোগ পোৱা নগ’ল।', msg_no_complaints: 'আপোনাৰ কোনো অভিযোগ নাই।', msg_no_active: 'কোনো সক্ৰিয় অভিযোগ নাই।', msg_no_archived: 'কোনো আৰ্কাইভ অভিযোগ নাই।',
        select_priority: 'প্ৰাধান্য নিৰ্বাচন কৰক', priority_low: 'নিম্ন', priority_high: 'উচ্চ', priority_urgent: 'জৰুৰী',
        err_email: 'অবৈধ ইমেইল', err_phone: 'ফোন নম্বৰ ১০ টা সংখ্যাৰ হ’ব লাগিব', err_text: 'খালী থাকিব নোৱাৰে', err_required: 'এইটো প্ৰয়োজনীয়',
        err_profile: 'প্ৰফাইলৰ ভুল ঠিক কৰক', err_login: 'লগইনৰ আগতে ভুল ঠিক কৰক', err_worker: 'কৰ্মীৰ প্ৰফাইলৰ ভুল ঠিক কৰক', err_complaint: 'সকলো পূৰণ কৰক।',
        btn_signup: 'ছাইন আপ', btn_create_acc: 'একাউণ্ট খোলক', signup_name: 'সম্পূৰ্ণ নাম', signup_username: 'ইউজাৰনেম', signup_email: 'ইমেইল', signup_phone: 'ফোন নম্বৰ', signup_password: 'পাছৱৰ্ড বনাওক', signup_state: 'ৰাজ্য নিৰ্বাচন কৰক', signup_pincode: 'পিনক’ড', signup_address: 'সম্পূৰ্ণ ঠিকনা', gender_male: 'পুৰুষ', gender_female: 'মহিলা', text_already_acc: 'একাউণ্ট আছে নেকি?', btn_login_link: 'লগইন',
        help_title: 'সহায়', help_step1_title: 'অভিযোগ কৰা', help_step1_desc1: 'যাওক।', help_step1_desc2: 'বিভাগ নিৰ্বাচন কৰক।', help_step1_desc3: 'স্থান দিয়ক।', help_step1_desc4: 'বৰ্ণনা কৰক।', help_step1_desc5: 'ফটো আপলোড কৰক।', help_step1_desc6: 'দাখিল কৰক।',
        help_step2_title: 'স্থিতি ট্ৰেক কৰা', help_step2_desc1: 'ট্ৰেকলৈ যাওক।', help_step2_desc2: 'অভিযোগ চাওক।', help_step2_desc3: 'প্ৰগতি পৰীক্ষা কৰক।', help_step2_desc4: 'কৰ্মীৰ নাম চাওক।',
        help_step3_title: 'চাপৰ্ট', help_step3_desc1: 'চেট ক্লিক কৰক।', help_step3_desc2: 'মেছেজ পঠিয়াওক।', help_step3_desc3: 'নটিফিকেশ্বন পাওক।', help_step3_desc4: 'জৰুৰীৰ বাবে কওক।'
    }
};

extraLangs.forEach(lang => {
    if (!i18n[lang]) {
        if (extraDicts[lang]) {
            i18n[lang] = extraDicts[lang];
        } else {
            i18n[lang] = { ...i18n['en'] };
        }
        
        // Basic Overrides for requested missing major languages
        if(lang === 'ur') {
            i18n[lang].login_title = 'پورٹل میں خوش آمدید';
            i18n[lang].user_role = 'صارف';
            i18n[lang].admin_role = 'ایڈمن';
            i18n[lang].worker_role = 'کارکن';
        } else if(lang === 'or') {
            i18n[lang].login_title = 'ପୋର୍ଟାଲକୁ ସ୍ୱାଗତ';
            i18n[lang].user_role = 'ଉପଭୋକ୍ତା';
            i18n[lang].admin_role = 'ଆଡମିନ';
            i18n[lang].worker_role = 'କର୍ମୀ';
        } else if(lang === 'as') {
            i18n[lang].login_title = 'পৰ্টেললৈ স্বাগতম';
            i18n[lang].user_role = 'ব্যৱহাৰকাৰী';
            i18n[lang].admin_role = 'এডমিন';
            i18n[lang].worker_role = 'কৰ্মী';
        }
    }
});
window.t = function(key) {
    const langKey = window.currentLang || 'en';
    const dict = typeof i18n !== 'undefined' && i18n[langKey] ? i18n[langKey] : (typeof i18n !== 'undefined' ? i18n['en'] : {});
    if (dict[key]) return dict[key];
    console.warn('Missing translation key: ' + key + ' for language: ' + langKey);
    return (typeof i18n !== 'undefined' && i18n['en'] && i18n['en'][key]) ? i18n['en'][key] : key;
};

function applyTranslations() {
    const langKey = window.currentLang || 'en';
    const t = typeof i18n !== 'undefined' && i18n[langKey] ? i18n[langKey] : {};
    
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        const val = window.t(key);
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
            el.placeholder = val;
        } else {
            el.textContent = val;
        }
    });

    const map = {
        '.login-title-i18n': 'login_title',
        '.login-sub-i18n': 'login_sub',
        'button[data-role="user"]': 'user_role',
        'button[data-role="admin"]': 'admin_role',
        'button[data-role="worker"]': 'worker_role',
        '#link-to-signup': 'btn_signup'
    };
    for (const [selector, key] of Object.entries(map)) {
        const el = document.querySelector(selector);
        if (el) el.textContent = window.t(key);
    }
    const btnLogin = document.querySelector('#login-form button span:first-child');
    if(btnLogin) btnLogin.textContent = window.t('btn_login');
    
    ['signup-name', 'signup-username', 'signup-email', 'signup-phone', 'signup-password', 'signup-pincode', 'signup-address'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.placeholder = window.t(id.replace('-', '_'));
    });
    
    if (typeof refreshActiveViews === 'function') refreshActiveViews();
    
    // Sync the header language dropdown select value
    const headerLangSelect = document.getElementById('btn-lang-toggle');
    if (headerLangSelect) {
        headerLangSelect.value = langKey;
    }
}
function toggleTheme() {
    if (!window.SettingsManager) return;
    const currentTheme = window.SettingsManager.get('theme_mode');
    let nextTheme = 'dark';
    if (currentTheme === 'system') {
        const isSystemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        nextTheme = isSystemDark ? 'light' : 'dark';
    } else {
        nextTheme = currentTheme === 'light' ? 'dark' : 'light';
    }
    const prefs = window.SettingsManager.preferences;
    prefs.theme_mode = nextTheme;
    window.SettingsManager.saveAll(prefs);
    
    // Update the select dropdown in settings view if it exists
    const themeSelect = document.getElementById('settings-theme-select');
    if (themeSelect) themeSelect.value = nextTheme;
}

function loadTheme() {
    if (window.SettingsManager) {
        window.SettingsManager.init();
    }
}

function addActivityLog(type, message, complaintId = null) {
    const activity = {
        type, // 'creation', 'assignment', 'status', 'resolution', 'verification'
        message,
        complaintId,
        timestamp: new Date().toISOString(),
        user: currentUser ? currentUser.username : 'System'
    };
    activities.unshift(activity);
    if (activities.length > 50) activities.pop(); // Keep last 50
    localStorage.setItem('aura_activities', JSON.stringify(activities));
    renderActivityFeed();
}

function renderActivityFeed() {
    const container = document.getElementById('activity-feed');
    if (!container) return;
    
    if (activities.length === 0) {
        container.innerHTML = '<div class="text-muted" style="text-align: center; padding: 20px; font-size: 0.9rem;">No recent activity</div>';
        return;
    }

    container.innerHTML = activities.map(act => {
        let icon = 'notifications';
        let color = 'var(--primary)';
        if (act.type === 'creation') { icon = 'add_circle'; color = '#22c55e'; }
        if (act.type === 'assignment') { icon = 'person_add'; color = '#06b6d4'; }
        if (act.type === 'status') { icon = 'update'; color = '#f59e0b'; }
        if (act.type === 'resolution') { icon = 'check_circle'; color = '#22c55e'; }
        if (act.type === 'verification') { icon = 'verified'; color = '#3b82f6'; }

        const time = new Date(act.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        
        return `
            <div class="activity-item" style="display: flex; gap: 12px; align-items: flex-start; padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.05);">
                <div style="background: ${color}22; color: ${color}; padding: 6px; border-radius: 8px; display: flex;">
                    <span class="material-icons-outlined" style="font-size: 18px;">${icon}</span>
                </div>
                <div style="flex: 1;">
                    <div style="font-size: 0.85rem; color: var(--text);">${act.message}</div>
                    <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">${time} ${act.complaintId ? '• ' + act.complaintId : ''}</div>
                </div>
            </div>
        `;
    }).join('');
}

function renderRecentComplaintsTable() {
    const container = document.getElementById('recent-complaints-table-body');
    if (!container) return;

    // Filter by department if needed
    let filtered = complaints;
    if (currentUser && currentUser.role === 'admin' && currentUser.department && currentUser.department !== 'All') {
        filtered = complaints.filter(c => c.department === currentUser.department);
    }

    // Sort by timestamp desc
    const sorted = [...filtered].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 10);

    if (sorted.length === 0) {
        container.innerHTML = '<tr><td colspan="6" style="padding: 20px; text-align: center;" class="text-muted">No recent complaints</td></tr>';
        return;
    }

    container.innerHTML = sorted.map(c => {
        const date = new Date(c.timestamp).toLocaleDateString();
        let statusClass = 'pending';
        if (c.status === 'Assigned') statusClass = 'assigned';
        if (c.status === 'In Progress') statusClass = 'progress';
        if (c.status === 'Resolved') statusClass = 'resolved';
        
        const priorityClass = c.urgency === 'Critical' ? 'rejected' : (c.urgency === 'High' ? 'rejected' : (c.urgency === 'Medium' ? 'assigned' : 'pending'));

        return `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.05); transition: background 0.3s; cursor:pointer;" onmouseover="this.style.background='rgba(255,255,255,0.02)'" onmouseout="this.style.background='transparent'" onclick="openAdminModal('${c.id}')">
                <td style="padding: 12px 8px;">
                    <div style="font-weight: 500; font-size: 0.9rem;">${c.text.substring(0, 40)}${c.text.length > 40 ? '...' : ''}</div>
                    <div style="font-size: 0.75rem; color: var(--text-muted);">${c.id} • ${date}</div>
                </td>
                <td style="padding: 12px 8px;"><span class="badge" style="font-size: 0.7rem;">${c.department}</span></td>
                <td style="padding: 12px 8px; font-size: 0.85rem; color: var(--text-muted);">${loc}</td>
                <td style="padding: 12px 8px;"><span class="badge ${priorityClass}" style="font-size: 0.7rem;">${c.urgency}</span></td>
                <td style="padding: 12px 8px; font-size: 0.85rem;">${c.workerAssigned || '<span class="text-muted">Unassigned</span>'}</td>
                <td style="padding: 12px 8px;"><span class="badge ${statusClass}" style="font-size: 0.7rem;">${c.status}</span></td>
            </tr>
        `;
    }).join('');
}

let analyticsCharts = {};

function renderAdvancedAnalytics() {
    const timeframeEl = document.getElementById('analytics-timeframe');
    if (!timeframeEl) return;
    const timeframe = timeframeEl.value;
    
    // 1. Calculate Growth Rate
    const now = new Date();
    const currentPeriod = complaints.filter(c => {
        const date = new Date(c.timestamp);
        if (timeframe === 'today') {
            const startOfToday = new Date();
            startOfToday.setHours(0,0,0,0);
            return date >= startOfToday;
        }
        if (timeframe === 'weekly') return (now - date) / (1000 * 60 * 60 * 24) <= 7;
        return (now - date) / (1000 * 60 * 60 * 24) <= 30;
    }).length;
    
    const prevPeriod = complaints.filter(c => {
        const date = new Date(c.timestamp);
        const days = (now - date) / (1000 * 60 * 60 * 24);
        if (timeframe === 'today') {
            const startOfPrevDay = new Date();
            startOfPrevDay.setDate(startOfPrevDay.getDate() - 1);
            startOfPrevDay.setHours(0,0,0,0);
            const endOfPrevDay = new Date();
            endOfPrevDay.setHours(0,0,0,0);
            return date >= startOfPrevDay && date < endOfPrevDay;
        }
        if (timeframe === 'weekly') return days > 7 && days <= 14;
        return days > 30 && days <= 60;
    }).length;

    const growth = prevPeriod === 0 ? (currentPeriod > 0 ? 100 : 0) : ((currentPeriod - prevPeriod) / prevPeriod * 100).toFixed(1);
    const growthEl = document.getElementById('analytic-growth');
    if (growthEl) {
        growthEl.textContent = `${growth > 0 ? '+' : ''}${growth}%`;
        growthEl.style.color = growth > 0 ? 'var(--danger)' : 'var(--success)';
    }

    // 2. Average Resolution Time
    const resolved = complaints.filter(c => c.status === 'Resolved' && c.timestamp && c.resolvedAt);
    let avgHours = 0;
    if (resolved.length > 0) {
        const totalHours = resolved.reduce((acc, c) => {
            return acc + (new Date(c.resolvedAt) - new Date(c.timestamp)) / (1000 * 60 * 60);
        }, 0);
        avgHours = (totalHours / resolved.length).toFixed(1);
    }
    const avgTimeEl = document.getElementById('analytic-avg-time');
    if (avgTimeEl) avgTimeEl.textContent = `${avgHours}h`;

    // 3. Efficiency
    const efficiency = complaints.length === 0 ? 0 : (complaints.filter(c => c.status === 'Resolved').length / complaints.length * 100).toFixed(1);
    const efficiencyEl = document.getElementById('analytic-efficiency');
    if (efficiencyEl) efficiencyEl.textContent = `${efficiency}%`;

    // Charts
    initAnalyticsCharts(timeframe);
    renderAnalyticsWorkerPerformance();
}

function renderAnalyticsWorkerPerformance() {
    const container = document.getElementById('analytics-worker-stats');
    if (!container) return;

    const workerStats = {};
    complaints.forEach(c => {
        if (c.workerAssigned) {
            if (!workerStats[c.workerAssigned]) workerStats[c.workerAssigned] = { resolved: 0, total: 0, ratingSum: 0, ratingCount: 0 };
            workerStats[c.workerAssigned].total++;
            if (c.status === 'Resolved') workerStats[c.workerAssigned].resolved++;
            if (c.rating) {
                workerStats[c.workerAssigned].ratingSum += Number(c.rating);
                workerStats[c.workerAssigned].ratingCount++;
            }
        }
    });

    const workers = Object.entries(workerStats)
        .map(([name, stats]) => {
            const wDetails = aura_users[name] ? aura_users[name].name : name;
            return { 
                name: wDetails, 
                ...stats, 
                efficiency: stats.total > 0 ? (stats.resolved / stats.total * 100).toFixed(0) : 0,
                avgRating: stats.ratingCount > 0 ? (stats.ratingSum / stats.ratingCount).toFixed(1) : 'N/A'
            };
        })
        .sort((a, b) => b.resolved - a.resolved)
        .slice(0, 5);

    if (workers.length === 0) {
        container.innerHTML = '<div class="text-muted" style="text-align: center; padding-top: 40px;">No performance data available</div>';
        return;
    }

    container.innerHTML = workers.map(w => `
        <div class="worker-perf-item">
            <div style="display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 0.9rem;">
                <span style="font-weight: 500;">${w.name} ${w.avgRating !== 'N/A' ? `<span style="color:#fbbf24;font-size:0.8rem;">★${w.avgRating}</span>` : ''}</span>
                <span class="text-muted">${w.resolved}/${w.total} Resolved</span>
            </div>
            <div class="progress-container" style="height: 8px; margin: 0;">
                <div class="progress-fill" style="width: ${w.efficiency}%"></div>
            </div>
        </div>
    `).join('');
    
    renderAnalyticsDeptPerformance();
}

function renderAnalyticsDeptPerformance() {
    const container = document.getElementById('analytics-dept-stats');
    if (!container) return;

    const deptStats = {};
    complaints.forEach(c => {
        if (c.department) {
            if (!deptStats[c.department]) deptStats[c.department] = { resolved: 0, total: 0, ratingSum: 0, ratingCount: 0 };
            deptStats[c.department].total++;
            if (c.status === 'Resolved') deptStats[c.department].resolved++;
            if (c.rating) {
                deptStats[c.department].ratingSum += Number(c.rating);
                deptStats[c.department].ratingCount++;
            }
        }
    });

    const depts = Object.entries(deptStats)
        .map(([name, stats]) => {
            return { 
                name, 
                ...stats, 
                efficiency: stats.total > 0 ? (stats.resolved / stats.total * 100).toFixed(0) : 0,
                avgRating: stats.ratingCount > 0 ? (stats.ratingSum / stats.ratingCount).toFixed(1) : 'N/A'
            };
        })
        .sort((a, b) => {
            if (b.avgRating !== 'N/A' && a.avgRating !== 'N/A') return b.avgRating - a.avgRating;
            return b.resolved - a.resolved;
        })
        .slice(0, 5);

    if (depts.length === 0) {
        container.innerHTML = '<div class="text-muted" style="text-align: center; padding-top: 40px;">No department data available</div>';
        return;
    }

    container.innerHTML = depts.map(d => `
        <div class="worker-perf-item">
            <div style="display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 0.9rem;">
                <span style="font-weight: 500;">${d.name} ${d.avgRating !== 'N/A' ? `<span style="color:#fbbf24;font-size:0.8rem;">★${d.avgRating}</span>` : ''}</span>
                <span class="text-muted">${d.resolved}/${d.total} Resolved</span>
            </div>
            <div class="progress-container" style="height: 8px; margin: 0;">
                <div class="progress-fill" style="width: ${d.efficiency}%"></div>
            </div>
        </div>
    `).join('');
}

function initAnalyticsCharts(timeframe = 'monthly') {
    if (typeof Chart === 'undefined') return;

    // Filter complaints by timeframe
    const now = new Date();
    const filteredComplaints = complaints.filter(c => {
        const date = new Date(c.timestamp);
        if (timeframe === 'today') {
            const startOfToday = new Date();
            startOfToday.setHours(0,0,0,0);
            return date >= startOfToday;
        }
        if (timeframe === 'weekly') return (now - date) / (1000 * 60 * 60 * 24) <= 7;
        return (now - date) / (1000 * 60 * 60 * 24) <= 30;
    });

    // Colors
    const colors = {
        primary: getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#8b5cf6',
        accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#06b6d4',
        success: getComputedStyle(document.documentElement).getPropertyValue('--success').trim() || '#10b981',
        warning: getComputedStyle(document.documentElement).getPropertyValue('--warning').trim() || '#f59e0b',
        danger: getComputedStyle(document.documentElement).getPropertyValue('--danger').trim() || '#ef4444',
        text: getComputedStyle(document.documentElement).getPropertyValue('--text-main').trim() || '#f8fafc',
        muted: getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#94a3b8'
    };

    // Dept Distribution
    const depts = {};
    filteredComplaints.forEach(c => depts[c.department] = (depts[c.department] || 0) + 1);
    
    updateChart('chart-dept-distribution', 'bar', {
        labels: Object.keys(depts).length > 0 ? Object.keys(depts) : ['No Data'],
        datasets: [{
            label: 'Complaints',
            data: Object.values(depts).length > 0 ? Object.values(depts) : [0],
            backgroundColor: colors.primary + '88',
            borderColor: colors.primary,
            borderWidth: 2,
            borderRadius: 6,
            hoverBackgroundColor: colors.primary
        }]
    });

    // Trend Logic (Actual data if possible, else smooth mock)
    const last6Days = [];
    for(let i=5; i>=0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        last6Days.push(d.toLocaleDateString('en-US', { weekday: 'short' }));
    }

    const trendData = last6Days.map((day, idx) => {
        const dayComplaints = complaints.filter(c => {
            const date = new Date(c.timestamp);
            return date.toLocaleDateString('en-US', { weekday: 'short' }) === day;
        }).length;
        return dayComplaints || (idx * 5 + Math.floor(Math.random() * 10)); // Mix actual and mock for demo
    });

    updateChart('chart-monthly-trends', 'line', {
        labels: last6Days,
        datasets: [{
            label: 'New Grievances',
            data: trendData,
            fill: true,
            borderColor: colors.accent,
            backgroundColor: colors.accent + '22',
            tension: 0.4,
            pointBackgroundColor: colors.accent,
            pointRadius: 4
        }]
    });

    // Resolution Status
    const statusCounts = {
        'Resolved': filteredComplaints.filter(c => c.status === 'Resolved').length,
        'Pending': filteredComplaints.filter(c => c.status === 'Pending').length,
        'Assigned/Progress': filteredComplaints.filter(c => c.status === 'Assigned' || c.status === 'In Progress').length,
        'Rejected': filteredComplaints.filter(c => c.status === 'Rejected').length
    };

    updateChart('chart-status-pie', 'doughnut', {
        labels: Object.keys(statusCounts),
        datasets: [{
            data: Object.values(statusCounts),
            backgroundColor: [colors.success, colors.warning, colors.primary, colors.danger],
            borderWidth: 0,
            hoverOffset: 10
        }]
    });
}

function updateChart(id, type, data) {
    const ctx = document.getElementById(id);
    if (!ctx) return;

    if (analyticsCharts[id]) {
        analyticsCharts[id].destroy();
    }

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const gridColor = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    const textColor = isDark ? '#94a3b8' : '#64748b';

    analyticsCharts[id] = new Chart(ctx, {
        type: type,
        data: data,
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 2000, easing: 'easeOutQuart' },
            plugins: {
                legend: {
                    display: type === 'doughnut',
                    position: 'bottom',
                    labels: { color: textColor, padding: 20, font: { family: "'Outfit', sans-serif", size: 12 } }
                },
                tooltip: {
                    backgroundColor: isDark ? '#1e1b4b' : '#ffffff',
                    titleColor: isDark ? '#f8fafc' : '#0f172a',
                    bodyColor: isDark ? '#94a3b8' : '#64748b',
                    borderColor: 'rgba(139, 92, 246, 0.3)',
                    borderWidth: 1,
                    padding: 12,
                    displayColors: false
                }
            },
            scales: type === 'bar' || type === 'line' ? {
                y: { 
                    grid: { color: gridColor }, 
                    ticks: { color: textColor, font: { size: 11 } },
                    beginAtZero: true
                },
                x: { 
                    grid: { display: false }, 
                    ticks: { color: textColor, font: { size: 11 } } 
                }
            } : {}
        }
    });
}

// Initialization
function checkEscalations() {
    const now = new Date();
    let escalatedCount = 0;
    
    // Check Complaints
    complaints.forEach(c => {
        if (c.status !== 'Resolved' && c.status !== 'Rejected' && c.status !== 'Closed') {
            const created = new Date(c.timestamp);
            const diffHours = (now - created) / (1000 * 60 * 60);
            
            if (!c.escalationLevel) c.escalationLevel = 0;
            if (!c.escalationHistory) c.escalationHistory = [];
            
            let needsEscalation = false;
            let newLevel = c.escalationLevel;
            
            // Level 0: Worker, Level 1: Officer (48h), Level 2: Dept Head (72h), Level 3: Super Admin (96h)
            if (c.escalationLevel === 0 && diffHours > 48) { newLevel = 1; needsEscalation = true; }
            else if (c.escalationLevel === 1 && diffHours > 72) { newLevel = 2; needsEscalation = true; }
            else if (c.escalationLevel === 2 && diffHours > 96) { newLevel = 3; needsEscalation = true; }
            
            if (needsEscalation) {
                c.escalationLevel = newLevel;
                c.escalationHistory.push({
                    level: newLevel,
                    timestamp: new Date().toISOString()
                });
                escalatedCount++;
            }
        }
    });
    if (escalatedCount > 0) saveComplaints();
    
    // Check Queries (Contact Us)
    let queryEscalated = false;
    contacts.forEach(q => {
        if (q.status === 'New') {
            const created = new Date(q.timestamp);
            const diffHours = (now - created) / (1000 * 60 * 60);
            if (diffHours > 24) {
                q.status = 'Escalated';
                queryEscalated = true;
            }
        }
    });
    if (queryEscalated) saveContacts();
}

function init() {
    if (!localStorage.getItem('aura_reset_accounts_3')) {
        localStorage.removeItem('aura_users');
        localStorage.removeItem('aura_complaints');
        localStorage.removeItem('aura_remember');
        localStorage.removeItem('aura_wipe_legacy_v5');
        localStorage.setItem('aura_reset_accounts_3', 'true');
        aura_users = {};
        complaints = [];
    }
    
    // Always ensure predefined admin accounts are present
    Object.assign(aura_users, PREDEFINED_USERS);
    localStorage.setItem('aura_users', JSON.stringify(aura_users));

    setupEventListeners();
    setupFormValidation();
    updateAdminStats();
    renderRecentComplaintsTable();
    renderActivityFeed();
    applyTranslations();
    loadTheme();
    initMap();
    initFirebaseRealtime();
    checkEscalations();

    // Check if remember me exists
    const remembered = localStorage.getItem('aura_remember');
    if (remembered) {
        document.getElementById('login-username').value = remembered;
        document.getElementById('login-remember').checked = true;
    }
}

// Map Globals
let submitMap, submitMarker, liveLocationMarker;

// Department Colors
const deptColors = {
    'Public Department': '#fbbf24', // yellow
    'Water Department': '#3b82f6', // blue
    'Electricity Department': '#facc15', // bright yellow
    'Municipal Department': '#22c55e', // green
    'Police Department': '#ef4444', // red
    'Other': '#9ca3af' // gray
};

async function reverseGeocode(lat, lng) {
    try {
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`);
        const data = await response.json();
        if (data && data.address) {
            const area = data.address.suburb || data.address.neighbourhood || data.address.village || '';
            const city = data.address.city || data.address.town || data.address.county || '';
            const state = data.address.state || '';
            const pincode = data.address.postcode || '';
            
            let addressParts = [area, city, state, pincode].filter(p => p !== '');
            if (addressParts.length > 0) {
                return addressParts.join(', ');
            }
        }
        return `GPS: ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    } catch (e) {
        console.error("Geocoding error", e);
        return `GPS: ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    }
}

function initMap() {
    if (typeof L === 'undefined') return;
    setTimeout(() => {
        const indiaBounds = L.latLngBounds([6.75, 68.1], [35.5, 97.4]);

        const mapSubmitEl = document.getElementById('submit-map');
        if (mapSubmitEl) {
            if (submitMap) {
                submitMap.remove();
            }
            submitMap = L.map('submit-map', {
                maxBounds: indiaBounds,
                maxBoundsViscosity: 1.0,
                minZoom: 4,
                maxZoom: 18,
                zoomControl: true,
                attributionControl: false
            }).setView([20.5937, 78.9629], 5);

            L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
                maxZoom: 19
            }).addTo(submitMap);
            
            setTimeout(() => submitMap.invalidateSize(), 500);

            submitMap.on('click', async function(e) {
                if(submitMarker) submitMap.removeLayer(submitMarker);
                submitMarker = L.marker(e.latlng).addTo(submitMap);
                document.getElementById('complaint-lat').value = e.latlng.lat;
                document.getElementById('complaint-lng').value = e.latlng.lng;
                
                document.getElementById('complaint-location').value = "Fetching address...";
                const address = await reverseGeocode(e.latlng.lat, e.latlng.lng);
                document.getElementById('complaint-location').value = address;
            });

            document.getElementById('btn-auto-locate').addEventListener('click', () => {
                if ("geolocation" in navigator) {
                    const btn = document.getElementById('btn-auto-locate');
                    const originalText = btn.innerHTML;
                    btn.innerHTML = '<span class="material-icons-outlined pulsing-icon" style="font-size: 14px; margin: 0;">my_location</span> Locating...';
                    
                    navigator.geolocation.getCurrentPosition(async position => {
                        const lat = position.coords.latitude;
                        const lng = position.coords.longitude;
                        
                        // Check if within India bounds
                        if (!indiaBounds.contains([lat, lng])) {
                            showToast("Location is outside supported area (India).", "error");
                            btn.innerHTML = originalText;
                            return;
                        }

                        submitMap.setView([lat, lng], 15);
                        if(submitMarker) submitMap.removeLayer(submitMarker);
                        submitMarker = L.marker([lat, lng]).addTo(submitMap);
                        
                        // Add live location indicator
                        if(liveLocationMarker) submitMap.removeLayer(liveLocationMarker);
                        liveLocationMarker = L.circleMarker([lat, lng], {
                            radius: 8,
                            fillColor: "#3b82f6",
                            color: "#fff",
                            weight: 2,
                            opacity: 1,
                            fillOpacity: 0.8
                        }).addTo(submitMap);

                        document.getElementById('complaint-lat').value = lat;
                        document.getElementById('complaint-lng').value = lng;
                        
                        document.getElementById('complaint-location').value = "Fetching address...";
                        const address = await reverseGeocode(lat, lng);
                        document.getElementById('complaint-location').value = address;
                        
                        showToast("Location detected!", "success");
                        btn.innerHTML = originalText;
                    }, () => {
                        showToast("Location access denied.", "error");
                        btn.innerHTML = originalText;
                    });
                }
            });
        }

    }, 500);
}



// Firebase Realtime
function initFirebaseRealtime() {
    if (typeof db !== 'undefined') {
        db.collection('complaints').onSnapshot(snapshot => {
            const newComplaints = [];
            snapshot.forEach(doc => {
                newComplaints.push(doc.data());
            });
            // If length changed or status changed, notify
            if (complaints.length > 0 && newComplaints.length > complaints.length) {
                if (userRole === 'admin') {
                    showToast('New complaint received via Firebase!', 'info');
                    document.getElementById('notif-dot').classList.remove('hidden');
                }
            }
            complaints = newComplaints.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));
            try {
                localStorage.setItem('aura_complaints', JSON.stringify(complaints));
            } catch (e) {
                console.warn('Failed to save to localStorage in onSnapshot:', e);
            }
            refreshActiveViews();
        }, err => {
            console.error("Firebase realtime error:", err);
        });

        db.collection('users').onSnapshot(snapshot => {
            snapshot.forEach(doc => {
                aura_users[doc.id] = doc.data();
            });
            localStorage.setItem('aura_users', JSON.stringify(aura_users));
            if (currentUser && aura_users[currentUser.username]) {
                currentUser.profile = aura_users[currentUser.username];
                if (typeof populateProfileForms === 'function') populateProfileForms();
            }
        }, err => {
            console.error("Firebase users realtime error:", err);
        });

        db.collection('contacts').onSnapshot(snapshot => {
            const newContacts = [];
            snapshot.forEach(doc => {
                newContacts.push(doc.data());
            });
            contacts = newContacts.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));
            try {
                localStorage.setItem('aura_contacts', JSON.stringify(contacts));
            } catch (e) {
                console.warn('Failed to save contacts to localStorage in onSnapshot:', e);
            }
            if (typeof refreshActiveViews === 'function') refreshActiveViews();
        }, err => {
            console.error("Firebase contacts realtime error:", err);
        });
    }
}

function refreshActiveViews() {
    if (userRole === 'user') {
        renderUserComplaints();
        if (typeof renderUserQueries === 'function') renderUserQueries();
    }
    if (userRole === 'admin') {
        renderAdminComplaints();
        updateAdminStats();
        renderAdminArchive();
        renderRecentComplaintsTable();
        renderActivityFeed();
        renderLeaderboard();
        if (typeof renderAdminWorkerMessages === 'function') renderAdminWorkerMessages();
        if (typeof renderAdminFeedback === 'function') renderAdminFeedback();
        if (typeof renderAdminQueries === 'function') renderAdminQueries();
        if (typeof renderAdminMapDashboard === 'function') renderAdminMapDashboard();
    }
    if (userRole === 'worker') {
        renderWorkerTasks();
        renderWorkerArchive();
        renderLeaderboard();
    }
    if (typeof updateEmergencyBanner === 'function') updateEmergencyBanner();
    if (userRole === 'admin' && typeof initAdminMap === 'function') initAdminMap();
    if (typeof populateNotifications === 'function') populateNotifications();
}

function setupEventListeners() {
    // Role Toggle (Citizen/Worker/Admin)
    document.querySelectorAll('.toggle-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            userRole = e.target.dataset.role;

            const loginForm = document.getElementById('login-form');
            const signupForm = document.getElementById('signup-form');
            const signupLink = document.getElementById('link-to-signup');
            const signupSep = document.getElementById('signup-separator');

            if (userRole === 'admin') {
                // Remove signup option for admin
                if (signupLink) signupLink.style.display = 'none';
                if (signupSep) signupSep.style.display = 'none';
                
                // If currently on signup form, switch back to login
                if (signupForm && !signupForm.classList.contains('hidden')) {
                    signupForm.classList.add('hidden');
                    if (loginForm) loginForm.classList.remove('hidden');
                }
            } else {
                if (signupLink) signupLink.style.display = '';
                if (signupSep) signupSep.style.display = '';
            }
        });
    });

    // Admin Portals Navigation
    const linkToAdminPortals = document.getElementById('link-to-admin-portals');
    if (linkToAdminPortals) {
        linkToAdminPortals.addEventListener('click', (e) => {
            e.preventDefault();
            pages.login.classList.add('hidden');
            document.getElementById('sec-admin-portals').classList.remove('hidden');
        });
    }

    const btnBackToLogin = document.getElementById('btn-back-to-login');
    if (btnBackToLogin) {
        btnBackToLogin.addEventListener('click', () => {
            document.getElementById('sec-admin-portals').classList.add('hidden');
            pages.login.classList.remove('hidden');
        });
    }

    const btnBackToPortals = document.getElementById('btn-back-to-portals');
    if (btnBackToPortals) {
        btnBackToPortals.addEventListener('click', () => {
            document.getElementById('sec-admin-dept-login').classList.add('hidden');
            document.getElementById('sec-admin-portals').classList.remove('hidden');
        });
    }

    // Department Portal Cards
    document.querySelectorAll('.dept-portal-card').forEach(card => {
        card.addEventListener('click', (e) => {
            const dept = e.currentTarget.dataset.dept;
            const color = e.currentTarget.dataset.color;
            
            document.getElementById('sec-admin-portals').classList.add('hidden');
            document.getElementById('sec-admin-dept-login').classList.remove('hidden');
            
            // Set up the login screen for this department
            document.getElementById('dept-login-department').value = dept;
            document.getElementById('dept-login-title').textContent = dept + ' Login';
            
            // Apply color theme
            const icon = document.getElementById('dept-login-icon');
            const submitBtn = document.getElementById('btn-dept-login-submit');
            const cardEl = document.getElementById('dept-login-card');
            
            icon.style.color = color;
            submitBtn.style.backgroundColor = color;
            cardEl.style.borderColor = color;
            
            // Auto focus
            setTimeout(() => document.getElementById('dept-login-username').focus(), 100);
        });
    });

    const linkSignup = document.getElementById('link-to-signup');
    if (linkSignup) {
        linkSignup.addEventListener('click', (e) => {
            e.preventDefault();
            document.getElementById('login-form').classList.add('hidden');
            const signupForm = document.getElementById('signup-form');
            if(signupForm) signupForm.classList.remove('hidden');
            
            const adminBtn = document.getElementById('admin-role-btn');
            if(adminBtn) adminBtn.style.display = 'none';
            if(userRole === 'admin') {
                document.querySelector('.toggle-btn[data-role="user"]').click();
            }
        });
    }

    const linkLogin = document.getElementById('link-to-login');
    if (linkLogin) {
        linkLogin.addEventListener('click', (e) => {
            e.preventDefault();
            document.getElementById('login-form').classList.remove('hidden');
            const signupForm = document.getElementById('signup-form');
            if(signupForm) {
                signupForm.classList.add('hidden');
                signupForm.reset();
            }
            const adminBtn = document.getElementById('admin-role-btn');
            if(adminBtn) adminBtn.style.display = '';
        });
    }

    // Login Form
    document.getElementById('login-form').addEventListener('submit', handleLogin);
    const deptLoginForm = document.getElementById('dept-login-form');
    if (deptLoginForm) {
        deptLoginForm.addEventListener('submit', handleDeptLogin);
    }
    
    // Signup Form
    const signupForm = document.getElementById('signup-form');
    if(signupForm) signupForm.addEventListener('submit', handleSignup);

    // Logout
    document.getElementById('btn-logout').addEventListener('click', logout);

    // Theme Toggle
    const btnTheme = document.getElementById('btn-theme-toggle');
    if (btnTheme) btnTheme.addEventListener('click', toggleTheme);

    // Admin Clickable Stats for Filtering
    document.querySelectorAll('.clickable-stat').forEach(card => {
        card.addEventListener('click', (e) => {
            const status = e.currentTarget.dataset.status;
            adminDashboardFilter = status; // Update global filter state
            
            // Visual feedback: Highlight selected card
            document.querySelectorAll('.clickable-stat').forEach(c => {
                c.style.borderColor = 'var(--border)';
                c.classList.remove('active-filter');
            });
            e.currentTarget.style.borderColor = 'var(--accent)';
            e.currentTarget.classList.add('active-filter');

            // Refresh UI: Complaints grid and Map
            renderAdminComplaints();
            if (typeof initAdminMap === 'function') initAdminMap();
            
            showToast(`Filtering by: ${status}`, 'info');
        });
    });

    // Language Toggle
    // --- DYNAMIC I18N PATCH FOR ALL 13 LANGUAGES ---
(function patchTranslations() {
    const newKeysEN = {
        "faq_q1": "How long does it take to resolve a complaint?",
        "faq_a1": "Standard resolution time is 48 hours. Critical issues are escalated immediately.",
        "faq_q2": "Can I reopen a closed complaint?",
        "faq_a2": "Yes, you can reopen a complaint within 15 days of resolution if you are not satisfied with the fix.",
        "faq_q3": "What happens if my query is not answered?",
        "faq_a3": "Queries not answered within 24 hours are automatically escalated to higher authorities.",
        "govt_services_title": "Government Services & Emergency Hub",
        "govt_services_desc": "Quick access to important contacts and services.",
        "emergency_numbers": "Emergency Numbers",
        "dept_contacts": "Department Contacts",
        "citizen_links": "Citizen Links",
        "contact_us_title": "Contact Us",
        "contact_us_desc": "Have an issue? Reach out to us.",
        "query_tracking_title": "My Queries",
        "query_date": "Date",
        "query_subject": "Subject",
        "query_status": "Status",
        "query_admin_reply": "Admin Reply",
        "query_no_queries": "No queries submitted yet.",
        "query_not_logged_in": "Please log in to see your queries.",
        "admin_map_title": "Complaint Geographical Distribution",
        "admin_map_desc": "Track complaints across regions",
        "admin_map_filters": "Map Filters",
        "admin_map_dept": "Department",
        "admin_map_status": "Status",
        "admin_map_pri": "Priority",
        "admin_map_dist": "District",
        "admin_map_state": "State",
        "admin_map_apply": "Apply Filters",
        "nav_notifications": "Notifications",
        "nav_settings": "Settings"
    };

    const langs = ['en', 'hi', 'ta', 'te', 'kn', 'ml', 'mr', 'gu', 'bn', 'pa', 'ur', 'or', 'as'];
    langs.forEach(lang => {
        if (!i18n[lang]) i18n[lang] = {};
        // Ideally we fetch actual translations here. For now, fallback to EN for missing keys to prevent UI breakage
        // as requested by the user: "If a translation key is missing, display English."
        Object.keys(newKeysEN).forEach(k => {
            if (!i18n[lang][k]) {
                i18n[lang][k] = newKeysEN[k]; // Fallback
            }
        });
        
        // Inject specific translations for new sidebar nav keys
                                const customLangsData = {
            'en': { nav_notifications: 'Notifications', nav_settings: 'Settings', contact_name: 'Name', contact_email_phone: 'Email / Phone', contact_subject: 'Subject', contact_message: 'Message / Query', btn_contact_submit: 'Submit Query', settings_title: 'Portal Settings', settings_theme: 'Theme Mode', settings_lang: 'Language Selection', settings_notif: 'Enable Notifications', settings_sound: 'Enable Sound Effects', settings_location: 'Enable Auto-Location', btn_save_settings: 'Save Preferences', btn_reset_settings: 'Reset to Default', theme_light: 'Light Mode', theme_dark: 'Dark Mode', theme_system: 'System Default', settings_desc_theme: 'Customize how the portal interface looks on your screen', settings_desc_lang: 'Choose your preferred reading and voice language', settings_desc_notif: 'Receive real-time push alerts and status changes', settings_desc_sound: 'Play audio feedback for actions and achievements', settings_desc_loc: 'Auto-fill your location when filing a new grievance', lang_en: 'English', lang_ta: 'Tamil (தமிழ்)', lang_hi: 'Hindi (हिन्दी)', lang_ml: 'Malayalam (മലയാളം)', lang_kn: 'Kannada (ಕನ್ನಡ)', lang_te: 'Telugu (తెలుగు)', lang_mr: 'Marathi (मराठी)', lang_gu: 'Gujarati (ગુજરાતી)', lang_bn: 'Bengali (বাংলা)', lang_pa: 'Punjabi (ਪੰਜਾਬੀ)', lang_ur: 'Urdu (اردو)', lang_or: 'Odia (ଓଡ଼ିଆ)', lang_as: 'Assamese (অসমীয়া)', admin_nav_overview: 'Overview', admin_nav_archive: 'Archive', admin_nav_leaderboard: 'Leaderboard', admin_nav_analytics: 'Analytics', admin_nav_feedback: 'Feedback & Ratings', admin_nav_map: 'Map Dashboard', admin_nav_queries: 'Contact Queries', admin_nav_settings: 'Settings', admin_stat_total: 'Total', admin_stat_pending: 'Pending', admin_stat_inprogress: 'In Progress', admin_stat_resolved: 'Resolved', admin_stat_critical: 'Critical', admin_stat_delayed: 'Delayed (>3 Days)', admin_stat_total_users: 'Total Users', admin_stat_total_workers: 'Total Workers', lbl_recent_complaints: 'Recent Complaints', btn_view_all: 'View All', th_complaint: 'Complaint', th_department: 'Department', th_area: 'Area', th_priority: 'Priority', th_worker: 'Worker', th_status: 'Status', lbl_recent_activity: 'Recent Activity', lbl_no_recent_activity: 'No recent activity', btn_refresh: 'Refresh', lbl_worker_leaderboard: 'Worker Leaderboard', lbl_worker_leaderboard_desc: 'Top performing workers ranked by resolution count and speed.', lbl_search_worker_placeholder: 'Search worker by name...', lbl_sort_by: 'Sort', lbl_sort_highest_coins: 'Highest Coins', lbl_sort_most_completed: 'Most Completed', lbl_sort_best_rating: 'Best Rating', th_rank: 'Rank', th_worker_name: 'Worker Name', th_completed_works: 'Completed Works', th_completion_pct: 'Completion %', th_badge: 'Badge', lbl_completion: 'completion', badge_bronze: 'Bronze Rank', badge_silver: 'Silver Rank', badge_gold: 'Gold Rank', lbl_suspended: 'SUSPENDED', lbl_no_worker_records: 'No matching worker records found.', lbl_slot_open: 'Slot Open', lbl_rank_n_top_performer: 'Rank #{rank} Top Performer', lbl_tasks: 'Tasks', lbl_coins: 'Coins', lbl_rating: 'Rating', lbl_system_analytics: 'System Analytics', lbl_system_analytics_desc: 'Comprehensive overview of platform performance and trends.', lbl_period: 'Period', opt_period_today: 'Today', opt_period_weekly: 'Last 7 Days', opt_period_monthly: 'Last 30 Days', btn_export_pdf: 'Export PDF', lbl_dept_distribution: 'Department Distribution', lbl_num_complaints: 'Number of Complaints', lbl_resolution_status: 'Resolution Status', lbl_worker_performance: 'Worker Performance', lbl_dept_performance: 'Department Performance', admin_dashboard: 'Admin Dashboard', worker_nav_tasks: 'My Tasks', worker_nav_archive: 'Archive', worker_nav_coins: 'My Coins', worker_nav_profile: 'Profile', worker_assigned_tasks: 'Assigned Tasks', worker_task_progress: 'Task Completion Progress', worker_tasks_completed: 'Tasks Completed', worker_assigned: 'Assigned', worker_assigned_map: 'Assigned Area Map', worker_active_tasks: 'All Active Tasks', worker_aura_ai: 'Aura AI Assistant', worker_aura_desc: 'This is an AI Chatbot that helps you enter a complaint. Upload a photo of the issue, and I\'ll analyze it to draft a complaint for you automatically.', worker_select_dept: 'Select Department First', worker_upload_photo: 'Upload Photo', emergency_hub_title: 'Government Services & Emergency Hub', emergency_hub_desc: 'Quick access to important contacts and services.' },
            'ta': { nav_govt_services: 'அரசு சேவைகள்', nav_notifications: 'ಅறிவிப்புகள்', nav_settings: 'அமைப்புகள்', contact_name: 'பெயர்', contact_email_phone: 'மின்னஞ்சல் / தொலைபேசி', contact_subject: 'பொருள்', contact_message: 'செய்தி / கேள்வி', btn_contact_submit: 'கேள்வியை சமர்ப்பிக்கவும்', settings_title: 'அமைப்புகள்', settings_theme: 'தீம் முறைமை', settings_lang: 'மொழி தேர்வு', settings_notif: 'அறிவிப்புகளை இயக்கு', settings_sound: 'ஒலி விளைவுகளை இயக்கு', settings_location: 'தானியங்கி இருப்பிடத்தை இயக்கு', btn_save_settings: 'விருப்பங்களைச் சேमी', btn_reset_settings: 'இயல்புநிலைக்கு மீட்டமை', theme_light: 'ஒளி முறைமை', theme_dark: 'இருண்ட முறைமை', theme_system: 'கணினி இயல்புநிலை', settings_desc_theme: 'உங்கள் திரையில் போர்டல் இடைமுகம் எவ்வாறு தோற்றமளிக்கிறது என்பதைத் தனிப்பயனாக்குங்கள்', settings_desc_lang: 'நீங்கள் விரும்பும் வாசிப்பு மற்றும் குரல் மொழியைத் தேர்வுசெய்க', settings_desc_notif: 'நிகழ்நேர புஷ் விழிப்பூட்டல்கள் மற்றும் நிலை மாற்றங்களைப் பெறுக', settings_desc_sound: 'செயல்கள் ಮತ್ತು ಸಾಧನೆಗಳಿಗಾಗಿ ಆಡಿಯೊ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಪ್ಲೇ ಮಾಡಿ', settings_desc_loc: 'புதிய குறையை தாக்கல் செய்யும் போது உங்கள் இருப்பிடத்தை தானாக நிரப்புக', lang_en: 'ஆங்கிலம் (English)', lang_ta: 'தமிழ் (Tamil)', lang_hi: 'இந்தி (Hindi)', lang_ml: 'மலையாளம் (Malayalam)', lang_kn: 'கன்னடம் (Kannada)', lang_te: 'தெலுங்கு (Telugu)', lang_mr: 'மராத்தி (Marathi)', lang_gu: 'குஜராத்தி (Gujarati)', lang_bn: 'பெங்காலி (Bengali)', lang_pa: 'பஞ்சாபி (Punjabi)', lang_ur: 'உருது (Urdu)', lang_or: 'ஒடியா (Odia)', lang_as: 'அசாமீஸ் (Assamese)', admin_nav_overview: 'மேலோட்டம்', admin_nav_archive: 'காப்பகம்', admin_nav_leaderboard: 'தரவரிசைப் பட்டியல்', admin_nav_analytics: 'பகுப்பாய்வு', admin_nav_feedback: 'கருத்துகள் & மதிப்பீடுகள்', admin_nav_map: 'வரைபடக் கட்டுப்பாட்டுப் பலகை', admin_nav_queries: 'தொடர்பு கேள்விகள்', admin_nav_settings: 'அமைப்புகள்', admin_stat_total: 'மொத்தம்', admin_stat_pending: 'நிலுவையில்', admin_stat_inprogress: 'செயல்பாட்டில்', admin_stat_resolved: 'தீர்க்கப்பட்டது', admin_stat_critical: 'அவசரம்', admin_stat_delayed: 'தாமதமானது (>3 நாட்கள்)', admin_stat_total_users: 'மொத்த பயனர்கள்', admin_stat_total_workers: 'மொத்த பணியாளர்கள்', lbl_recent_complaints: 'சமீபத்திய புகார்கள்', btn_view_all: 'அனைத்தையும் காட்டு', th_complaint: 'புகார்', th_department: 'துறை', th_area: 'பகுதி', th_priority: 'முன்னுரிமை', th_worker: 'பணியாளர்', th_status: 'நிலை', lbl_recent_activity: 'சமீபத்திய செயல்பாடு', lbl_no_recent_activity: 'சமீபத்திய செயல்பாடுகள் எதுவும் இல்லை', btn_refresh: 'புதுப்பி', lbl_worker_leaderboard: 'பணியாளர் தரவரிசை', lbl_worker_leaderboard_desc: 'தீர்வு எண்ணிக்கை மற்றும் வேகத்தின் அடிப்படையில் சிறந்த பணியாளர்கள்.', lbl_search_worker_placeholder: 'பெயர் மூலம் பணியாளரைத் தேடு...', lbl_sort_by: 'வரிசைப்படுத்து', lbl_sort_highest_coins: 'அதிக நாணயங்கள்', lbl_sort_most_completed: 'அதிகம் முடித்தவை', lbl_sort_best_rating: 'சிறந்த மதிப்பீடு', th_rank: 'தரம்', th_worker_name: 'பணியாளர் பெயர்', th_completed_works: 'முடிக்கப்பட்ட பணிகள்', th_completion_pct: 'முடித்த சதவீதம் %', th_badge: 'பேட்ஜ்', lbl_completion: 'முடித்தவை', badge_bronze: 'வெண்கல ரேங்க்', badge_silver: 'வெள்ளி ரேங்க்', badge_gold: 'தங்க ரேங்க்', lbl_suspended: 'இடைநீக்கம் செய்யப்பட்டது', lbl_no_worker_records: 'பணியாளர் பதிவுகள் எதுவும் காணப்படவில்லை.', lbl_slot_open: 'காலியிடம் உள்ளது', lbl_rank_n_top_performer: 'தரம் #{rank} சிறந்த பணியாளர்', lbl_tasks: 'பணிகள்', lbl_coins: 'நாணயங்கள்', lbl_rating: 'மதிப்பீடு', lbl_system_analytics: 'கணினி பகுப்பாய்வு', lbl_system_analytics_desc: 'தளம் செயல்திறன் மற்றும் போக்குகளின் விரிவான மேலோட்டம்.', lbl_period: 'காலம்', opt_period_today: 'இன்று', opt_period_weekly: 'கடந்த 7 நாட்கள்', opt_period_monthly: 'கடந்த 30 நாட்கள்', btn_export_pdf: 'PDF ஆக ஏற்றுமதி செய்', lbl_dept_distribution: 'துறை விநியோகம்', lbl_num_complaints: 'புகார்களின் எண்ணிக்கை', lbl_resolution_status: 'தீர்க்கப்பட்ட நிலை', lbl_worker_performance: 'பணியாளர் செயல்திறன்', lbl_dept_performance: 'துறை செயல்திறன்', admin_dashboard: 'நிர்வாகக் கட்டுப்பாட்டுப் பலகை', worker_nav_tasks: 'எனது பணிகள்', worker_nav_archive: 'காப்பகம்', worker_nav_coins: 'எனது நாணயங்கள்', worker_nav_profile: 'சுயவிவரம்', worker_assigned_tasks: 'ஒதுக்கப்பட்ட பணிகள்', worker_task_progress: 'பணி முடித்த முன்னேற்றம்', worker_tasks_completed: 'பணிகள் முடிக்கப்பட்டன', worker_assigned: 'ஒதுக்கப்பட்டது', worker_assigned_map: 'ஒதுக்கப்பட்ட பகுதி வரைபடம்', worker_active_tasks: 'அனைத்து செயலில் உள்ள பணிகள்', worker_aura_ai: 'ஆரா AI உதவியாளர்', worker_aura_desc: 'இது ஒரு குறை தீர்க்க உதவும் AI சாட்பಾட் ஆகும். புகைப்படத்தை பதிவேற்றினால் அதுவே குறையைத் தயாரிக்கும்.', worker_select_dept: 'துறையை முதலில் தேர்ந்தெடுக்கவும்', worker_upload_photo: 'புகைப்படத்தைப் பதிவேற்று', emergency_hub_title: 'அரசு சேவைகள் மற்றும் அவசர உதவி மையம்', emergency_hub_desc: 'முக்கிய தொடர்புகள் மற்றும் சேவைகளுக்கான விரைவான அணுகல்.' },
            'hi': { nav_govt_services: 'सरकारी सेवाएँ', nav_notifications: 'सूचनाएं', nav_settings: 'सेटिंग्स', contact_name: 'नाम', contact_email_phone: 'ईमेल / फोन', contact_subject: 'विषय', contact_message: 'संदेश / प्रश्न', btn_contact_submit: 'प्रश्न सबमिट करें', settings_title: 'पोर्टल सेटिंग्स', settings_theme: 'थीम मोड', settings_lang: 'भाषा का चयन', settings_notif: 'सूचनाएं सक्षम करें', settings_sound: 'ध्वनि प्रभाव सक्षम करें', settings_location: 'ऑटो-लोकेशन सक्षम करें', btn_save_settings: 'प्राथमिकताएं सहेजें', btn_reset_settings: 'डिफ़ॉल्ट पर रीसेट करें', theme_light: 'लाइट मोड', theme_dark: 'डार्क मोड', theme_system: 'सिस्टम डिफ़ॉल्ट', settings_desc_theme: 'कस्टमाइज़ करें कि पोर्टल इंटरफ़ेस आपकी स्क्रीन पर कैसा दिखता है', settings_desc_lang: 'अपनी पसंदीदा पढ़ने और आवाज़ की भाषा चुनें', settings_desc_notif: 'रीयल-टाइम पुश अलर्ट और स्थिति परिवर्तन प्राप्त करें', settings_desc_sound: 'कार्यों और उपलब्धियों के लिए ऑडियो फीडबैक चलाएं', settings_desc_loc: 'नई शिकायत दर्ज करते समय अपना स्थान स्वतः भरें', lang_en: 'अंग्रेज़ी (English)', lang_ta: 'तमिल (Tamil)', lang_hi: 'हिन्दी (Hindi)', lang_ml: 'मलयालम (Malayalam)', lang_kn: 'कन्नड़ (Kannada)', lang_te: 'तेलुगु (Telugu)', lang_mr: 'मराठी (Marathi)', lang_gu: 'गुजराती (Gujarati)', lang_bn: 'बंगाली (Bengali)', lang_pa: 'पंजाबी (Punjabi)', lang_ur: 'उर्दू (Urdu)', lang_or: 'ओडिया (Odia)', lang_as: 'असमिया (Assamese)', admin_nav_overview: 'अवलोकन', admin_nav_archive: 'संग्रह', admin_nav_leaderboard: 'लीडरबोर्ड', admin_nav_analytics: 'विश्लेषण', admin_nav_feedback: 'प्रतिक्रिया और रेटिंग', admin_nav_map: 'मानचित्र डैशबोर्ड', admin_nav_queries: 'संपर्क प्रश्न', admin_nav_settings: 'सेटिंग्स', admin_stat_total: 'कुल', admin_stat_pending: 'लंबित', admin_stat_inprogress: 'प्रगति पर', admin_stat_resolved: 'सुलझ गया', admin_stat_critical: 'गंभीर', admin_stat_delayed: 'विलंबित (>3 दिन)', admin_stat_total_users: 'कुल उपयोगकर्ता', admin_stat_total_workers: 'कुल कर्मचारी', lbl_recent_complaints: 'हाल की शिकायतें', btn_view_all: 'सभी देखें', th_complaint: 'शिकायत', th_department: 'विभाग', th_area: 'क्षेत्र', th_priority: 'प्राथमिकता', th_worker: 'कर्मचारी', th_status: 'स्थिति', lbl_recent_activity: 'हाल की गतिविधि', lbl_no_recent_activity: 'कोई हाल की गतिविधि नहीं', btn_refresh: 'रीफ्रेश', lbl_worker_leaderboard: 'कर्मचारी लीडरबोर्ड', lbl_worker_leaderboard_desc: 'समाधान संख्या और गति के आधार पर शीर्ष प्रदर्शन करने वाले कर्मचारी।', lbl_search_worker_placeholder: 'नाम से कर्मचारी खोजें...', lbl_sort_by: 'सॉर्ट करें', lbl_sort_highest_coins: 'उच्चतम सिक्के', lbl_sort_most_completed: 'सर्वाधिक पूर्ण', lbl_sort_best_rating: 'सर्वश्रेष्ठ रेटिंग', th_rank: 'रैंक', th_worker_name: 'कर्मचारी का नाम', th_completed_works: 'पूरे किए गए कार्य', th_completion_pct: 'पूर्णता %', th_badge: 'बैज', lbl_completion: 'पूर्णता', badge_bronze: 'कांस्य रैंक', badge_silver: 'रजत रैंक', badge_gold: 'स्वर्ण रैंक', lbl_suspended: 'निलंबित', lbl_no_worker_records: 'कोई मेल खाते कर्मचारी रिकॉर्ड नहीं मिले।', lbl_slot_open: 'स्लॉट खुला है', lbl_rank_n_top_performer: 'रैंक #{rank} शीर्ष प्रदर्शनकर्ता', lbl_tasks: 'कार्य', lbl_coins: 'सिक्के', lbl_rating: 'रेटिंग', lbl_system_analytics: 'सिस्टम विश्लेषण', lbl_system_analytics_desc: 'प्लेटफ़ॉर्म प्रदर्शन और रुझानों का व्यापक अवलोकन।', lbl_period: 'अवधि', opt_period_today: 'आज', opt_period_weekly: 'पिछले 7 दिन', opt_period_monthly: 'पिछले 30 दिन', btn_export_pdf: 'PDF निर्यात करें', lbl_dept_distribution: 'विभाग वितरण', lbl_num_complaints: 'शिकायतों की संख्या', lbl_resolution_status: 'समाधान स्थिति', lbl_worker_performance: 'कर्मचारी प्रदर्शन', lbl_dept_performance: 'विभाग प्रदर्शन', admin_dashboard: 'व्यवस्थापक डैशबोर्ड', worker_nav_tasks: 'मेरे कार्य', worker_nav_archive: 'संग्रह', worker_nav_coins: 'मेरे सिक्के', worker_nav_profile: 'प्रोफ़ाइल', worker_assigned_tasks: 'सौपे गए कार्य', worker_task_progress: 'कार्य पूर्णता प्रगति', worker_tasks_completed: 'पूरे किए गए कार्य', worker_assigned: 'सौंपा गया', worker_assigned_map: 'सौंपा गया क्षेत्र मानचित्र', worker_active_tasks: 'सभी सक्रिय कार्य', worker_aura_ai: 'Aura AI सहायक', worker_aura_desc: 'यह एक AI चैटबॉट है जो आपको शिकायत दर्ज करने में मदद करता है। समस्या का एक फोटो अपलोड करें, और मैं आपके लिए स्वचालित रूप से शिकायत तैयार करूंगा।', worker_select_dept: 'पहले विभाग चुनें', worker_upload_photo: 'फोटो अपलोड करें', emergency_hub_title: 'सरकारी सेवाएं और आपातकालीन हब', emergency_hub_desc: 'महत्वपूर्ण संपर्कों और सेवाओं तक त्वरित पहुंच।' },
            'ml': { nav_govt_services: 'സർക്കാർ സേവനങ്ങൾ', nav_notifications: 'അറിയിപ്പുകൾ', nav_settings: 'സജ്ജീകരണങ്ങൾ', contact_name: 'പേര്', contact_email_phone: 'ഇമെയിൽ / ഫോൺ', contact_subject: 'വിഷയം', contact_message: 'സന്ദേശം / ചോദ്യം', btn_contact_submit: 'ചോദ്യം സമർപ്പിക്കുക', settings_title: 'പോർട്ടൽ സജ്ജീകരണങ്ങൾ', settings_theme: 'തീം മോഡ്', settings_lang: 'ഭാഷ തിരഞ്ഞെടുക്കൽ', settings_notif: 'അറിയിപ്പുകൾ പ്രവർത്തനക്ഷമമാക്കുക', settings_sound: 'ശബ്ദ ഇഫക്റ്റുകൾ പ്രവർത്തനക്ഷമമാക്കുക', settings_location: 'യാന്ത്രിക-ലൊക്കേഷൻ പ്രവർത്തനക്ഷമമാക്കുക', btn_save_settings: 'മുൻഗണനകൾ സംരക്ഷിക്കുക', btn_reset_settings: 'സ്ഥിരസ്ഥിതിയിലേക്ക് പുനഃസജ്ജമാക്കുക', theme_light: 'ലൈറ്റ് മോഡ്', theme_dark: 'ഡാർക്ക് മോഡ്', theme_system: 'സിസ്റ്റം ഡിഫോൾട്ട്', settings_desc_theme: 'നിങ്ങളുടെ സ്‌ക്രീനിൽ പോർട്ടൽ ഇന്റർഫേസ് എങ്ങനെ കാണപ്പെടുന്നുവെന്ന് ഇഷ്‌ടാനುസൃതമാക്കുക', settings_desc_lang: 'നിങ്ങളുടെ ഇഷ്ടപ്പെട്ട വായനയും ശബ്ദവും ഉള്ള ഭാഷ തിരഞ്ഞെടുക്കുക', settings_desc_notif: 'തത്സമയ പുഷ് അലേർട്ടുകളും സ്റ്റാറ്റസ് മാറ്റങ്ങളും സ്വീകരിക്കുക', settings_desc_sound: 'പ്രവർത്തനങ്ങൾക്കും നേട്ടങ്ങൾക്കുമായി ഓഡിയോ ഫീഡ്‌ബാക്ക് പ്ലേ ചെയ്യുക', settings_desc_loc: 'പുതിയ പരാതി നൽകുമ്പോൾ നിങ്ങളുടെ സ്ഥാനം സ്വയമേവ പൂരിപ്പിക്കുക', lang_en: 'ഇംഗ്ലീഷ് (English)', lang_ta: 'തമിഴ് (Tamil)', lang_hi: 'ഹിന്ദി (Hindi)', lang_ml: 'മലയാളം (Malayalam)', lang_kn: 'കന്നഡ (Kannada)', lang_te: 'തെലുങ്ക് (Telugu)', lang_mr: 'മറാത്തി (Marathi)', lang_gu: 'ഗുജറാത്തി (Gujarati)', lang_bn: 'ബംഗാളി (Bengali)', lang_pa: 'പഞ്ചാബി (Punjabi)', lang_ur: 'ഉറുദു (Urdu)', lang_or: 'ഒഡിയ (Odia)', lang_as: 'അസാമീസ് (Assamese)', admin_nav_overview: 'അവലോകനം', admin_nav_archive: 'ആർക്കൈവ്', admin_nav_leaderboard: 'ലീഡർബോർഡ്', admin_nav_analytics: 'അനലിറ്റിക്സ്', admin_nav_feedback: 'ഫീഡ്‌ബാക്കും റേറ്റിംഗും', admin_nav_map: 'മാപ്പ് ഡാഷ്‌ബോർഡ്', admin_nav_queries: 'കോൺടാക്റ്റ് ചോദ്യങ്ങൾ', admin_nav_settings: 'ക്രമീകരണങ്ങൾ', admin_stat_total: 'ആകെ', admin_stat_pending: 'തീർപ്പാക്കാത്തത്', admin_stat_inprogress: 'പുരോഗമിക്കുന്നു', admin_stat_resolved: 'പരിഹരിച്ചു', admin_stat_critical: 'ഗുരുതരം', admin_stat_delayed: 'വൈകിയത് (>3 ദിവസം)', admin_stat_total_users: 'ആകെ ഉപയോക്താക്കൾ', admin_stat_total_workers: 'ആകെ ജീവനക്കാർ', lbl_recent_complaints: 'സമീപകാല പരാതികൾ', btn_view_all: 'എല്ലാം കാണുക', th_complaint: 'പരാതി', th_department: 'വകുപ്പ്', th_area: 'പ്രദേശം', th_priority: 'മുൻഗണന', th_worker: 'തൊഴിലാളി', th_status: 'നില', lbl_recent_activity: 'സമീപകാല പ്രവർത്തനം', lbl_no_recent_activity: 'സമീപകാല പ്രവർത്തനങ്ങളൊന്നുമില്ല', btn_refresh: 'പുതുക്കുക', lbl_worker_leaderboard: 'തൊഴിലാളി ലീഡർബോർഡ്', lbl_worker_leaderboard_desc: 'പരിഹാരങ്ങളുടെ എണ്ണവും വേഗതയും അടിസ്ഥാനമാക്കി മികച്ച തൊഴിലാളികൾ.', lbl_search_worker_placeholder: 'പേര് ഉപയോഗിച്ച് തൊഴിലാളിയെ തിരയുക...', lbl_sort_by: 'ക്രമീകരിക്കുക', lbl_sort_highest_coins: 'കൂടുതൽ കോയിനുകൾ', lbl_sort_most_completed: 'കൂടുതൽ പൂർത്തിയാക്കിയത്', lbl_sort_best_rating: 'മികച്ച റേറ്റിംഗ്', th_rank: 'റാങ്ക്', th_worker_name: 'തൊഴിലാളിയുടെ പേര്', th_completed_works: 'പൂർത്തിയാക്കിയ ജോലികൾ', th_completion_pct: 'പൂർത്തീകരണ നിരക്ക് %', th_badge: 'ബാഡ്ജ്', lbl_completion: 'പൂർത്തിയാക്കിയത്', badge_bronze: 'വെങ്കല റാങ്ക്', badge_silver: 'വെള്ളി റാങ്ക്', badge_gold: 'സ്വർണ്ണ റാങ്ക്', lbl_suspended: 'സസ്പെൻഡ് ചെയ്തു', lbl_no_worker_records: 'പൊരുത്തപ്പെടുന്ന തൊഴിലാളികളുടെ രേഖകളൊന്നും കണ്ടെത്തിയില്ല.', lbl_slot_open: 'സ്ലോട്ട് ലഭ്യമാണ്', lbl_rank_n_top_performer: 'റാങ്ക് #{rank} മികച്ച തൊഴിലാളി', lbl_tasks: 'ജോലികൾ', lbl_coins: 'കോയിനുകൾ', lbl_rating: 'റേറ്റിംഗ്', lbl_system_analytics: 'സിസ്റ്റം അനലിറ്റിക്സ്', lbl_system_analytics_desc: 'പ്ലാറ്റ്‌ഫോം പ്രകടനത്തിന്റെയും പ്രവണതകളുടെയും സമഗ്രമായ അവലോകനം.', lbl_period: 'കാലയളവ്', opt_period_today: 'ഇന്ന്', opt_period_weekly: 'കഴിഞ്ഞ 7 ദിവസം', opt_period_monthly: 'കഴിഞ്ഞ 30 ദിവസം', btn_export_pdf: 'PDF എക്സ്പോർട്ട് ചെയ്യുക', lbl_dept_distribution: 'വകുപ്പ് വിതരണം', lbl_num_complaints: 'പരാതികളുടെ എണ്ണം', lbl_resolution_status: 'പരിഹാര നില', lbl_worker_performance: 'തൊഴിലാളി പ്രകടനം', lbl_dept_performance: 'വകുപ്പ് പ്രകടനം', admin_dashboard: 'അഡ്മിൻ ഡാഷ്‌ബോർഡ്', worker_nav_tasks: 'എന്റെ ജോലികൾ', worker_nav_archive: 'ആർക്കൈവ്', worker_nav_coins: 'എന്റെ കോയിനുകൾ', worker_nav_profile: 'പ്രൊഫൈൽ', worker_assigned_tasks: 'ചുമതലപ്പെടുത്തിയ ജോലികൾ', worker_task_progress: 'ജോലി പൂർത്തീകരണ പുരോഗതി', worker_tasks_completed: 'പൂർത്തിയാക്കിയ ജോലികൾ', worker_assigned: 'ചുമതലപ്പെടുത്തി', worker_assigned_map: 'ചുമതലപ്പെടുത്തിയ പ്രദേശ മാപ്പ്', worker_active_tasks: 'സജീവമായ എല്ലാ ജോലികളും', worker_aura_ai: 'ഓറ AI അസിസ്റ്റന്റ്', worker_aura_desc: 'പരാതി നൽകാൻ നിങ്ങളെ സഹായിക്കുന്ന ഒരു AI ചാറ്റ്ബോട്ടാണിത്. പ്രശ്നത്തിന്റെ ഒരു ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക, ഞാൻ സ്വയമേവ പരാതി തയ്യാറാക്കാം.', worker_select_dept: 'ആദ്യം വകുപ്പ് തിരഞ്ഞെടുക്കുക', worker_upload_photo: 'ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക', emergency_hub_title: 'സർക്കാർ സേവനങ്ങളും അടിയന്തിര സഹായ കേന്ദ്രവും', emergency_hub_desc: 'പ്രധാന കോൺടാക്റ്റുകളിലേക്കും സേവനങ്ങളിലേക്കും വേഗത്തിലുള്ള ആക്സസ്.' },
            'kn': { nav_govt_services: 'ಸರ್ಕಾರಿ ಸೇವೆಗಳು', nav_notifications: 'ಅಧಿಸೂಚನೆಗಳು', nav_settings: 'ಸೆಟ್ಟಿಂಗ್ಗಳು', contact_name: 'ಹೆಸರು', contact_email_phone: 'ಇಮೇಲ್ / ಫೋನ್', contact_subject: 'ವಿಷಯ', contact_message: 'ಸಂದೇಶ / ಪ್ರಶ್ನೆ', btn_contact_submit: 'ಪ್ರಶ್ನೆ ಸಲ್ಲಿಸಿ', settings_title: 'ಪೋರ್ಟಲ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳು', settings_theme: 'ಥೀಮ್ ಮೋಡ್', settings_lang: 'ಭಾಷೆ ಆಯ್ಕೆ', settings_notif: 'ಅಧಿಸೂಚನೆಗಳನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿ', settings_sound: 'ಧ್ವನಿ ಪರಿಣಾಮಗಳನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿ', settings_location: 'ಸ್ವಯಂ-ಸ್ಥಳವನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿ', btn_save_settings: 'ಆದ್ಯತೆಗಳನ್ನು ಉಳಿಸಿ', btn_reset_settings: 'ಡೀಫಾಲ್ಟ್‌ಗೆ ಮರುಹೊಂದಿಸಿ', theme_light: 'ಲೈಟ್ ಮೋಡ್', theme_dark: 'ಡಾರ್ಕ್ ಮೋಡ್', theme_system: 'ಸಿಸ್ಟಮ್ ಡೀಫಾಲ್ಟ್', settings_desc_theme: 'ನಿಮ್ಮ ಪರದೆಯ ಮೇಲೆ ಪೋರ್ಟಲ್ ಇಂಟರ್ಫೇಸ್ ಹೇಗೆ ಕಾಣುತ್ತದೆ ಎಂಬುದನ್ನು ಕಸ್ಟಮೈಸ್ ಮಾಡಿ', settings_desc_lang: 'ನಿಮ್ಮ ಆದ್ಯತೆಯ ಓದುವಿಕೆ ಮತ್ತು ಧ್ವನಿ ಭಾಷೆಯನ್ನು ಆರಿಸಿ', settings_desc_notif: 'ನೈಜ-ಸಮಯದ ಪುಶ್ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಸ್ಥಿತಿ ಬದಲಾವಣೆಗಳನ್ನು ಸ್ವೀಕರಿಸಿ', settings_desc_sound: 'ಕ್ರಿಯೆಗಳು ಮತ್ತು ಸಾಧನೆಗಳಿಗಾಗಿ ಆಡಿಯೊ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಪ್ಲೇ ಮಾಡಿ', settings_desc_loc: 'ಹೊಸ ಕುಂದುಕೊರತೆಯನ್ನು ಸಲ್ಲಿಸುವಾಗ ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ಸ್ವಯಂ-ಭರ್ತಿ ಮಾಡಿ', lang_en: 'ಇಂಗ್ಲಿಷ್ (English)', lang_ta: 'ತಮಿಳು (Tamil)', lang_hi: 'ಹಿಂದಿ (Hindi)', lang_ml: 'ಮಲಯಾಳಂ (Malayalam)', lang_kn: 'ಕನ್ನಡ (Kannada)', lang_te: 'ತೆಲುಗು (Telugu)', lang_mr: 'ಮರಾಠಿ (Marathi)', lang_gu: 'ಗುಜರಾತಿ (Gujarati)', lang_bn: 'ಬೆಂಗಾಲಿ (Bengali)', lang_pa: 'ಪಂಜಾಬಿ (Punjabi)', lang_ur: 'ಉರ್ದು (Urdu)', lang_or: 'ಒಡಿಯಾ (Odia)', lang_as: 'ಅಸ್ಸಾಮಿ (Assamese)', admin_nav_overview: 'ಅವಲೋಕನ', admin_nav_archive: 'ಆರ್ಕೈವ್', admin_nav_leaderboard: 'ಲೀಡರ್‌ಬೋರ್ಡ್', admin_nav_analytics: 'ಅನಲಿಟಿಕ್ಸ್', admin_nav_feedback: 'ಪ್ರತಿಕ್ರಿಯೆ ಮತ್ತು ರೇಟಿಂಗ್', admin_nav_map: 'ನಕ್ಷೆ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್', admin_nav_queries: 'ಸಂಪರ್ಕ ಪ್ರಶ್ನೆಗಳು', admin_nav_settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು', admin_stat_total: 'ಒಟ್ಟು', admin_stat_pending: 'ಬಾಕಿ ಇರುವುದು', admin_stat_inprogress: 'ಪ್ರಗತಿಯಲ್ಲಿದೆ', admin_stat_resolved: 'ಬಗೆಹರಿಸಲಾಗಿದೆ', admin_stat_critical: 'ನಿರ್ಣಾಯಕ', admin_stat_delayed: 'ವಿಳಂಬವಾಗಿದೆ (>3 ದಿನಗಳು)', admin_stat_total_users: 'ಒಟ್ಟು ಬಳಕೆದಾರರು', admin_stat_total_workers: 'ಒಟ್ಟು ಕೆಲಸಗಾರರು', lbl_recent_complaints: 'ಇತ್ತೀಚಿನ ದೂರುಗಳು', btn_view_all: 'ಎಲ್ಲವನ್ನೂ ವೀಕ್ಷಿಸಿ', th_complaint: 'ದೂರು', th_department: 'ಇಲಾಖೆ', th_area: 'ಪ್ರದೇಶ', th_priority: 'ಆದ್ಯತೆ', th_worker: 'ಕೆಲಸಗಾರ', th_status: 'ಸ್ಥಿತಿ', lbl_recent_activity: 'ಇತ್ತೀಚಿನ ಚಟುವಟಿಕೆ', lbl_no_recent_activity: 'ಯಾವುದೇ ಇತ್ತೀಚಿನ ಚಟುವಟಿಕೆ ಇಲ್ಲ', btn_refresh: 'ರಿಫ್ರೆಶ್', lbl_worker_leaderboard: 'ಕೆಲಸಗಾರರ ಲೀಡರ್‌ಬೋರ್ಡ್', lbl_worker_leaderboard_desc: 'ದೂರು ಬಗೆಹರಿಸಿದ संख्या ಮತ್ತು ವೇಗದ ಆಧಾರದ ಮೇಲೆ ಉನ್ನತ ಕೆಲಸಗಾರರು.', lbl_search_worker_placeholder: 'ಹೆಸರಿನಿಂದ ಕೆಲಸಗಾರನನ್ನು ಹುಡುಕಿ...', lbl_sort_by: 'ವಿಂಗಡಿಸು', lbl_sort_highest_coins: 'ಹೆಚ್ಚಿನ ನಾಣ್ಯಗಳು', lbl_sort_most_completed: 'ಹೆಚ್ಚು ಪೂರ್ಣಗೊಂಡಿದ್ದು', lbl_sort_best_rating: 'ಉತ್ತಮ ರೇಟಿಂಗ್', th_rank: 'ಶ್ರೇಣಿ', th_worker_name: 'ಕೆಲಸಗಾರನ ಹೆಸರು', th_completed_works: 'ಪೂರ್ಣಗೊಂಡ ಕೆಲಸಗಳು', th_completion_pct: 'ಪೂರ್ಣಗೊಂಡ ಪ್ರಮಾಣ %', th_badge: 'ಬ್ಯಾಡ್ಜ್', lbl_completion: 'ಪೂರ್ಣಗೊಂಡಿದೆ', badge_bronze: 'ಕಂಚಿನ ಶ್ರೇಣಿ', badge_silver: 'ಬೆಳ್ಳಿ ಶ್ರೇಣಿ', badge_gold: 'ಚಿನ್ನದ ಶ್ರೇಣಿ', lbl_suspended: 'ಅಮಾನತುಗೊಳಿಸಲಾಗಿದೆ', lbl_no_worker_records: 'ಯಾವುದೇ ಕೆಲಸಗಾರ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.', lbl_slot_open: 'ಸ್ಲಾಟ್ ಮುಕ್ತವಾಗಿದೆ', lbl_rank_n_top_performer: 'ಶ್ರೇಣಿ #{rank} ಅಗ್ರ ಪ್ರದರ್ಶನಕಾರ', lbl_tasks: 'ಕಾರ್ಯಗಳು', lbl_coins: 'ನಾಣ್ಯಗಳು', lbl_rating: 'ರೇಟಿಂಗ್', lbl_system_analytics: 'ಸಿಸ್ಟಮ್ ಅನಾಲಿಟಿಕ್ಸ್', lbl_system_analytics_desc: 'ವೇದಿಕೆಯ ಕಾರ್ಯಕ್ಷಮತೆ ಮತ್ತು ಟ್ರೆಂಡ್‌ಗಳ ಸಮಗ್ರ ಅವಲೋಕನ.', lbl_period: 'ಅವಧಿ', opt_period_today: 'ಇಂದು', opt_period_weekly: 'ಕಳೆದ 7 ದಿನಗಳು', opt_period_monthly: 'ಕಳೆದ 30 ದಿನಗಳು', btn_export_pdf: 'PDF ರಫ್ತು ಮಾಡಿ', lbl_dept_distribution: 'ಇಲಾಖೆ ಹಂಚಿಕೆ', lbl_num_complaints: 'ದೂರುಗಳ ಸಂಖ್ಯೆ', lbl_resolution_status: 'ಪರಿಹಾರದ ಸ್ಥಿತಿ', lbl_worker_performance: 'ಕೆಲಸಗಾರರ ಕಾರ್ಯಕ್ಷಮತೆ', lbl_dept_performance: 'ಇಲಾಖೆಯ ಕಾರ್ಯಕ್ಷಮತೆ', admin_dashboard: 'ನಿರ್ವಾಹಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್', worker_nav_tasks: 'ನನ್ನ ಕಾರ್ಯಗಳು', worker_nav_archive: 'ಆರ್ಕೈವ್', worker_nav_coins: 'ನನ್ನ ನಾಣ್ಯಗಳು', worker_nav_profile: 'ಪ್ರೊಫೈಲ್', worker_assigned_tasks: 'ನಿಯೋಜಿತ ಕಾರ್ಯಗಳು', worker_task_progress: 'ಕಾರ್ಯ ಪೂರ್ಣಗೊಂಡ ಪ್ರಗತಿ', worker_tasks_completed: 'ಪೂರ್ಣಗೊಂಡ ಕಾರ್ಯಗಳು', worker_assigned: 'ನಿಯೋಜಿಸಲಾಗಿದೆ', worker_assigned_map: 'ನಿಯೋಜಿತ ಪ್ರದೇಶ ನಕ್ಷೆ', worker_active_tasks: 'ಎಲ್ಲಾ ಸಕ್ರಿಯ ಕಾರ್ಯಗಳು', worker_aura_ai: 'ಆರಾ AI ಸಹಾಯಕ', worker_aura_desc: 'ಇದು ದೂರು ದಾಖಲಿಸಲು ಸಹಾಯ ಮಾಡುವ AI ಚಾಟ್‌ಬಾಟ್ ಆಗಿದೆ. ಸಮಸ್ಯೆಯ ಫೋಟೋವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ, ನಾನು ನಿಮಗಾಗಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ದೂರು ರಚಿಸುತ್ತೇನೆ.', worker_select_dept: 'ಮೊದಲು ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ', worker_upload_photo: 'ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ', emergency_hub_title: 'ಸರ್ಕಾರಿ ಸೇವೆಗಳು ಮತ್ತು ತುರ್ತು ಕೇಂದ್ರ', emergency_hub_desc: 'ಪ್ರಮುಖ ಸಂಪರ್ಕಗಳು ಮತ್ತು ಸೇವೆಗಳಿಗೆ ತ್ವರಿತ ಪ್ರವೇಶ.' },
            'te': { nav_govt_services: 'ప్రభుత్వ సేవలు', nav_notifications: 'నోటిఫికేషన్లు', nav_settings: 'సెట్టింగ్స్', contact_name: 'పేరు', contact_email_phone: 'ఇమెయిల్ / ఫోన్', contact_subject: 'విషయం', contact_message: 'సందేశం / ప్రశ్న', btn_contact_submit: 'ప్రశ్నను సమర్పించండి', settings_title: 'పోర్టల్ సెట్టింగ్స్', settings_theme: 'థీమ్ మోడ్', settings_lang: 'భాష ఎంపిక', settings_notif: 'నోటిఫికేషన్లు ప్రారంభించండి', settings_sound: 'ధ్వని ప్రభావాలు ప్రారంభించండి', settings_location: 'స్వయంచాలక స్థానాన్ని ప్రారంభించండి', btn_save_settings: 'ప్రాధాన్యతలను సేవ్ చేయండి', btn_reset_settings: 'డిఫాల్ట్‌కు రీసెట్ చేయండి', theme_light: 'లైట్ మోడ్', theme_dark: 'డార్క్ మోడ్', theme_system: 'సిస్టమ్ డిఫాల్ట్', settings_desc_theme: 'పోర్టల్ ఇంటర్‌ఫేస్ మీ స్క్రీన్‌పై ఎలా కనిపిస్తుందో అనుకూలీకరించండి', settings_desc_lang: 'మీరు ఇష్టపడే పఠన మరియు స్వర భాషను ఎంచుకోండి', settings_desc_notif: 'నిజ-సమయ పుష్ హెచ్చరికలు మరియు స్థితి మార్పులను స్వీకరించండి', settings_desc_sound: 'చర్యలు మరియు విజయాల కోసం ఆడియో ఫీడ్‌బ్యాక్ ప్లే చేయండి', settings_desc_loc: 'కొత్త ఫిర్యాదును దాఖలు చేసేటప్పుడు మీ స్థానాన్ని స్వయంచాలకంగా పూరించండి', admin_nav_overview: 'అవలోకనం', admin_nav_archive: 'ఆర్కైవ్', admin_nav_leaderboard: 'లీడర్‌బోర్డ్', admin_nav_analytics: 'అనలిటిక్స్', admin_nav_feedback: 'అభిప్రాయాలు & రేటింగ్స్', admin_nav_map: 'మ్యాప్ డాష్‌బోర్డ్', admin_nav_queries: 'సంప్రదింపు ప్రశ్నలు', admin_nav_settings: 'సెట్టింగ్స్', admin_stat_total: 'మొత్తం', admin_stat_pending: 'పెండింగ్', admin_stat_inprogress: 'పురోగతిలో ఉంది', admin_stat_resolved: 'పరిష్కరించబడింది', admin_stat_critical: 'క్లిష్టమైన', admin_stat_delayed: 'ఆలస్యమైంది (>3 రోజులు)', admin_stat_total_users: 'మొత్తం వినియోగదారులు', admin_stat_total_workers: 'మొత్తం కార్మికులు', lbl_recent_complaints: 'ఇటీవలి ఫిర్యాదులు', btn_view_all: 'అన్నీ చూడండి', th_complaint: 'フィర్యాదు', th_department: 'విభాగం', th_area: 'ప్రాంతం', th_priority: 'ప్రాధాన్యత', th_worker: 'కార్మికుడు', th_status: 'స్థితి', lbl_recent_activity: 'ఇటీవలి కార్యాచరణ', lbl_no_recent_activity: 'ఇటీవలి కార్యాచరణ ఏదీ లేదు', btn_refresh: 'రీఫ్రెష్', lbl_worker_leaderboard: 'కార్మికుల లీడర్‌బోర్డ్', lbl_worker_leaderboard_desc: 'పరిష్కారాల సంఖ్య మరియు వేగం ఆధారంగా అగ్ర కార్మికులు.', lbl_search_worker_placeholder: 'పేరుతో కార్మికుడిని వెతకండి...', lbl_sort_by: 'క్రమబద్ధీకరించు', lbl_sort_highest_coins: 'అధిక నాణేలు', lbl_sort_most_completed: 'ఎక్కువ పూర్తయినవి', lbl_sort_best_rating: 'ఉత్తమ రేటింగ్', th_rank: 'ర్యాంక్', th_worker_name: 'కార్మికుడి పేరు', th_completed_works: 'పూర్తయిన పనులు', th_completion_pct: 'పూర్తయిన శాతం %', th_badge: 'బ్యాడ్జ్', lbl_completion: 'పూర్తయింది', badge_bronze: 'కంచు శ్రేణి', badge_silver: 'వెండి శ్రేణి', badge_gold: 'బంగారు శ్రేణి', lbl_suspended: 'అమానుషం చేయబడింది', lbl_no_worker_records: 'సరిపోలే కార్మికుల రికార్డులు కనుగొనబడలేదు.', lbl_slot_open: 'స్లాట్ తెరిచి ఉంది', lbl_rank_n_top_performer: 'ర్యాంక్ #{rank} అగ్ర ప్రదర్శకుడు', lbl_tasks: 'పనులు', lbl_coins: 'నాణేలు', lbl_rating: 'రేటింగ్', lbl_system_analytics: 'సిస్టమ్ విశ్లేషణ', lbl_system_analytics_desc: 'ప్లాట్‌ఫారమ్ పనితీరు మరియు ట్రెండ్‌ల సమగ్ర అవలోకనం.', lbl_period: 'వ్యవధి', opt_period_today: 'నేడు', opt_period_weekly: 'గత 7 రోజులు', opt_period_monthly: 'గత 30 రోజులు', btn_export_pdf: 'PDF ఎగుమతి చేయి', lbl_dept_distribution: 'విభాగాల పంపిణీ', lbl_num_complaints: 'ఫిర్యాదుల సంఖ్య', lbl_resolution_status: 'పరిష్కార స్థితి', lbl_worker_performance: 'కార్మికుల పనితీరు', lbl_dept_performance: 'విభాగాల పనితీరు', admin_dashboard: 'అడ్మిన్ డాష్‌బోర్డ్', worker_nav_tasks: 'నా పనులు', worker_nav_archive: 'ఆర్కൈవ్', worker_nav_coins: 'నా నాణేలు', worker_nav_profile: 'ప్రొఫైల్', worker_assigned_tasks: 'కేటాయించిన పనులు', worker_task_progress: 'పని పూర్తయిన ప్రగతి', worker_tasks_completed: 'పూర్తయిన పనులు', worker_assigned: 'కేటాయించబడింది', worker_assigned_map: 'కేటాయించిన ప్రాంతం మ్యాప్', worker_active_tasks: 'అన్ని క్రియాశీల పనులు', worker_aura_ai: 'Aura AI సహాయకుడు', worker_aura_desc: 'ఇది ఫిర్యాదు నమోదు చేయడంలో సహాయపడే AI చాట్‌బాట్. సమస్య ఫోటోను అప్‌లోడ్ చేయండి, నేను మీ కోసం స్వయంచాలికంగా ఫిర్యాదును తయారు చేస్తాను.', worker_select_dept: 'ముందు విభాగాన్ని ఎంచుకోండి', worker_upload_photo: 'ఫోటో అప్‌ಲೋడ్ చేయి', emergency_hub_title: 'ప్రభుత్వ సేవలు & అత్యవసర కేంద్రం', emergency_hub_desc: 'ముఖ్యమైన పరిచయాలు మరియు సేవలకు శీఘ్ర ప్రాప్యత.' },
            'ur': { nav_govt_services: 'سرکاری خدمات', nav_notifications: 'اطلاعات', nav_settings: 'ترتیبات', contact_name: 'نام', contact_email_phone: 'ای میل / فون', contact_subject: 'موضوع', contact_message: 'پیغام / سوال', btn_contact_submit: 'سوال جمع کروائیں', settings_title: 'پورٹل ترتیبات', settings_theme: 'تھیم موڈ', settings_lang: 'زبان کا انتخاب', settings_notif: 'اطلاعات فعال کریں', settings_sound: 'صوتی اثرات فعال کریں', settings_location: 'خودکار مقام فعال کریں', btn_save_settings: 'ترجیحات محفوظ کریں', btn_reset_settings: 'پہلے سے طے شدہ پر ری سیٹ کریں', theme_light: 'لائیٹ موڈ', theme_dark: 'ڈارک موڈ', theme_system: 'سسٹم ڈیفالٹ', settings_desc_theme: 'پورٹل انٹرفیس آپ کی سکرین پر کیسا لگتا ہے اسے حسب ضرورت بنائیں', settings_desc_lang: 'اپنی پسندیدہ پڑھنے اور آواز کی زبان منتخب کریں', settings_desc_notif: 'ریئل ٹائم پش الرٹس اور سٹیٹس کی تبدیلیاں حاصل کریں', settings_desc_sound: 'اقدامات اور کامیابیوں کے لیے آڈیو فیڈ بیک چلائیں', settings_desc_loc: 'نئی شکایت درج کرتے وقت اپنا مقام خود بخود پُر کریں', admin_nav_overview: 'جائزہ', admin_nav_archive: 'آرکائیو', admin_nav_leaderboard: 'لیڈر بورڈ', admin_nav_analytics: 'تجزیات', admin_nav_feedback: 'آراء اور درجہ بندی', admin_nav_map: 'نقشہ ڈیش بورڈ', admin_nav_queries: 'رابطہ سوالات', admin_nav_settings: 'ترتیبات', admin_stat_total: 'کل', admin_stat_pending: 'زیر التواء', admin_stat_inprogress: 'جاری ہے', admin_stat_resolved: 'حل ہو گیا', admin_stat_critical: 'انتہائی اہم', admin_stat_delayed: 'تاخیر شدہ (>3 دن)', admin_stat_total_users: 'کل صارفین', admin_stat_total_workers: 'کل ورکرز', lbl_recent_complaints: 'حالیہ شکایات', btn_view_all: 'سب دیکھیں', th_complaint: 'شکایت', th_department: 'محکمہ', th_area: 'علاقہ', th_priority: 'ترجیح', th_worker: 'ورکر', th_status: 'حیثیت', lbl_recent_activity: 'حالیہ سرگرمی', lbl_no_recent_activity: 'کوئی حالیہ سرگرمی نہیں', btn_refresh: 'ریفریش', lbl_worker_leaderboard: 'ورکر لیڈر بورڈ', lbl_worker_leaderboard_desc: 'حل کی تعداد اور رفتار کے لحاظ سے بہترین کارکردگی کا مظاہرہ کرنے والے ورکرز।', lbl_search_worker_placeholder: 'ورکر کا نام تلاش کریں...', lbl_sort_by: 'ترتیب دیں', lbl_sort_highest_coins: 'سب سے زیادہ سکے', lbl_sort_most_completed: 'سب سے زیادہ مکمل', lbl_sort_best_rating: 'بہترین درجہ بندی', th_rank: 'درجہ', th_worker_name: 'ورکر کا نام', th_completed_works: 'مکمل شدہ کام', th_completion_pct: 'پوری فیصد %', th_badge: 'بیج', lbl_completion: 'مکمل', badge_bronze: 'کانسی کا درجہ', badge_silver: 'چاندی کا درجہ', badge_gold: 'سونے کا درجہ', lbl_suspended: 'معطل شدہ', lbl_no_worker_records: 'کوئی مماثل ورکر ریکارڈ نہیں ملا۔', lbl_slot_open: 'سلاٹ کھلا ہے', lbl_rank_n_top_performer: 'درجہ #{rank} بہترین ورکر', lbl_tasks: 'کام', lbl_coins: 'سکے', lbl_rating: 'درجہ بندی', lbl_system_analytics: 'سستم تجزیات', lbl_system_analytics_desc: 'پلیٹ فارم کی کارکردگی اور رجحانات کا جامع جائزہ۔', lbl_period: 'مدت', opt_period_today: 'آج', opt_period_weekly: 'گزشتہ 7 دن', opt_period_monthly: 'گزشتہ 30 دن', btn_export_pdf: 'پی ڈی ایف ایکسپورٹ', lbl_dept_distribution: 'محکمہ کی تقسیم', lbl_num_complaints: 'شکایات کی تعداد', lbl_resolution_status: 'حل کی حیثیت', lbl_worker_performance: 'ورکر کی کارکردگی', lbl_dept_performance: 'محکمہ کی کارکردگی', admin_dashboard: 'ایڈمن ڈیش بورڈ', worker_nav_tasks: 'میرے کام', worker_nav_archive: 'آرکائیو', worker_nav_coins: 'میرے سکے', worker_nav_profile: 'پروفائل', worker_assigned_tasks: 'تفویض کردہ کام', worker_task_progress: 'کام کی تکمیل کی پیشرفت', worker_tasks_completed: 'کام مکمل ہو گئے', worker_assigned: 'تفویض کردہ', worker_assigned_map: 'تفویض کردہ علاقہ کا نقشہ', worker_active_tasks: 'تمام فعال کام', worker_aura_ai: 'Aura AI اسسٹنٹ', worker_aura_desc: 'یہ ایک AI چیٹ باٹ ہے جو آپ کو شکایت درج کرنے میں مدد کرتا ہے۔ مسئلہ کا ایک فوٹو اپ لوڈ کریں، اور میں آپ کے لیے خود بخود شکایت تیار کروں گا۔', worker_select_dept: 'پہلے محکمہ منتخب کریں', worker_upload_photo: 'تصویر اپ لوڈ کریں', emergency_hub_title: 'سرکاری خدمات اور ایمرجنسی ہب', emergency_hub_desc: 'اہم رابطوں اور خدمات تک فوری رسائی۔' },
            'mr': { nav_govt_services: 'सरकारी सेवा', nav_notifications: 'सूचना', nav_settings: 'सेटिंग्ज', contact_name: 'नाव', contact_email_phone: 'ईमेल / फोन', contact_subject: 'विषय', contact_message: 'संदेश / क्वेरी', btn_contact_submit: 'प्रश्न सबमिट करा', settings_title: 'पोर्टल सेटिंग्ज', settings_theme: 'थीम मोड', settings_lang: 'भाषा निवड', settings_notif: 'सूचना सक्षम करा', settings_sound: 'ध्वनी प्रभाव सक्षम करा', settings_location: 'स्वयंचलित स्थान सक्षम करा', btn_save_settings: 'प्राधान्ये जतन करा', btn_reset_settings: 'डीफॉल्टवर रीसेट करा', theme_light: 'लाइट मोड', theme_dark: 'डार्क मोड', theme_system: 'सिस्टम डीफॉल्ट', settings_desc_theme: 'पोर्टल इंटरफेस तुमच्या स्क्रीनवर कसा दिसतो ते सानुकूलित करा', settings_desc_lang: 'तुमची पसंतीची वाचन आणि आवाज भाषा निवडा', settings_desc_notif: 'रिअल-टाइम पुश अलर्ट आणि स्थिती बदल मिळवा', settings_desc_sound: 'कृती आणि यशासाठी ऑडिओ फीडबॅक प्ले करा', settings_desc_loc: 'नवीन तक्रार दाखल करताना तुमचे स्थान स्वयंचलितपणे भरा', admin_nav_overview: 'आढावा', admin_nav_archive: 'संग्रह', admin_nav_leaderboard: 'लीडरबोर्ड', admin_nav_analytics: 'विश्लेषण', admin_nav_feedback: 'अभिप्राय आणि रेटिंग', admin_nav_map: 'नकाशा डॅशबोर्ड', admin_nav_queries: 'संपर्क प्रश्न', admin_nav_settings: 'सेटिंग्ज', admin_stat_total: 'एकूण', admin_stat_pending: 'प्रलंबित', admin_stat_inprogress: 'प्रगतीपथावर', admin_stat_resolved: 'निराकरण झाले', admin_stat_critical: 'गंभीर', admin_stat_delayed: 'विलंबित (>३ दिवस)', admin_stat_total_users: 'एकूण वापरकर्ते', admin_stat_total_workers: 'एकूण कामगार', lbl_recent_complaints: 'अलीकडील तक्रारी', btn_view_all: 'सर्व पहा', th_complaint: 'तक्रार', th_department: 'विभाग', th_area: 'क्षेत्र', th_priority: 'प्राधान्य', th_worker: 'कामगार', th_status: 'स्थिती', lbl_recent_activity: 'अलीकडील क्रियाकलाप', lbl_no_recent_activity: 'अलीकडील कोणतीही क्रिया नाही', btn_refresh: 'रीफ्रेश', lbl_worker_leaderboard: 'कामगार लीडरबोर्ड', lbl_worker_leaderboard_desc: 'निवारण संख्या आणि वेगाच्या आधारे अव्वल कामगार.', lbl_search_worker_placeholder: 'नावाने कामगार शोधा...', lbl_sort_by: 'क्रमवारी लावा', lbl_sort_highest_coins: 'उच्चतम नाणी', lbl_sort_most_completed: 'सर्वाधिक पूर्ण', lbl_sort_best_rating: 'सर्वोत्तम रेटिंग', th_rank: 'रँक', th_worker_name: 'कामगाराचे नाव', th_completed_works: 'पूर्ण झालेली कामे', th_completion_pct: 'पूर्णता %', th_badge: 'बॅज', lbl_completion: 'पूर्ण झाले', badge_bronze: 'कांस्य रँक', badge_silver: 'रजत रँक', badge_gold: 'सुवर्ण रँक', lbl_suspended: 'निलंबित', lbl_no_worker_records: 'कोणतेही जुळणारे कामगार रेकॉर्ड आढळले नाहीत.', lbl_slot_open: 'स्लॉट उघडा आहे', lbl_rank_n_top_performer: 'रँक #{rank} अव्वल कामगिरी करणारा', lbl_tasks: 'कामे', lbl_coins: 'नाणी', lbl_rating: 'रेटिंग', lbl_system_analytics: 'सिस्टम विश्लेषण', lbl_system_analytics_desc: 'प्लॅटफॉर्म कामगिरी आणि ट्रेंडचे सर्वसमावेशक विहंगावलोकन.', lbl_period: 'कालावधी', opt_period_today: 'आज', opt_period_weekly: 'मागील ७ दिवस', opt_period_monthly: 'मागील ३० दिवस', btn_export_pdf: 'PDF निर्यात करा', lbl_dept_distribution: 'विभाग वितरण', lbl_num_complaints: 'तक्रारींची संख्या', lbl_resolution_status: 'निवारण स्थिती', lbl_worker_performance: 'कामगार कामगिरी', lbl_dept_performance: 'विभाग कामगिरी', admin_dashboard: 'प्रशासक डॅशबोर्ड', worker_nav_tasks: 'माझी कामे', worker_nav_archive: 'संग्रह', worker_nav_coins: 'माझी नाणी', worker_nav_profile: 'प्रोफाइल', worker_assigned_tasks: 'नेमून दिलेली कामे', worker_task_progress: 'काम पूर्णतेची प्रगती', worker_tasks_completed: 'पूर्ण झालेली कामे', worker_assigned: 'नेमून दिलेले', worker_assigned_map: 'नेमून दिलेल्या क्षेत्राचा नकाशा', worker_active_tasks: 'सर्व सक्रिय कामे', worker_aura_ai: 'Aura AI सहाय्यक', worker_aura_desc: 'हे एक AI चॅटबॉट आहे जे तुम्हाला तक्रार नोंदवण्यास मदत करते. समस्येचा फोटो अपलोड करा आणि मी तुमच्यासाठी स्वयंचलितपणे तक्रार मसुदा तयार करेन.', worker_select_dept: 'आधी विभाग निवडा', worker_upload_photo: 'फोटो अपलोड करा', emergency_hub_title: 'शासकीय सेवा आणि आपत्कालीन केंद्र', emergency_hub_desc: 'महत्वाचे संपर्क आणि सेवांमध्ये जलद प्रवेश.' },
            'gu': { nav_govt_services: 'સરકારી સેવાઓ', nav_notifications: 'સૂચનાઓ', nav_settings: 'સેટિંગ્સ', contact_name: 'નામ', contact_email_phone: 'ઇમેઇલ / ફોન', contact_subject: 'વિષય', contact_message: 'સંદેશ / પ્રશ્ન', btn_contact_submit: 'પ્રશ્ન સબમિટ કરો', settings_title: 'પોર્ટલ સેટિંગ્સ', settings_theme: 'થીમ મોડ', settings_lang: 'ભાષા પસંદગી', settings_notif: 'સૂચનાઓ સક્ષમ કરો', settings_sound: 'ધ્વનિ અસરો સક્ષમ કરો', settings_location: 'સ્વચાલિત સ્થાન સક્ષમ કરો', btn_save_settings: 'પસંદગીઓ સાચવો', btn_reset_settings: 'મૂળભૂત પર સેટ કરો', theme_light: 'લાઇટ મોડ', theme_dark: 'ડાર્ક મોડ', theme_system: 'સિસ્ટમ ડિફોલ્ટ', settings_desc_theme: 'પોર્ટલ ઇન્ટરફેસ તમારી સ્ક્રીન પર કેવો દેખાય છે તે કસ્ટમાઇઝ કરો', settings_desc_lang: 'તમારી પસંદગીની વાંચન અને વૉઇસ ભાષા પસંદ કરો', settings_desc_notif: 'રીઅલ-ટાઇમ પુશ ચેતવણીઓ અને સ્થિતિ ફેરફારો મેળવો', settings_desc_sound: 'ક્રિયાઓ અને સિદ્ધિઓ માટે ઑડિઓ પ્રતિસાદ ચલાવો', settings_desc_loc: 'નવી ફરિયાદ દાખલ કરતી વખતે તમારું સ્થાન સ્વચાલિત રીતે ભરો', admin_nav_overview: 'ઝાંખી', admin_nav_archive: 'આર્કાઇવ', admin_nav_leaderboard: 'લીડરબોર્ડ', admin_nav_analytics: 'વિશ્લેષણ', admin_nav_feedback: 'પ્રતિસાદ અને રેટિંગ્સ', admin_nav_map: 'નકશો ડેશબોર્ડ', admin_nav_queries: 'સંપર્ક પ્રશ્નો', admin_nav_settings: 'સેટિંગ્સ', admin_stat_total: 'કુલ', admin_stat_pending: 'બાકી', admin_stat_inprogress: 'પ્રગતિમાં', admin_stat_resolved: 'ઉકેલાયું', admin_stat_critical: 'ગંભીર', admin_stat_delayed: 'વિલંબિત (>૩ દિવસ)', admin_stat_total_users: 'કુલ વપરાશકર્તાઓ', admin_stat_total_workers: 'કુલ કામદારો', lbl_recent_complaints: 'તાજેતરની ફરિયાદો', btn_view_all: 'બધા જુઓ', th_complaint: 'ફરિયાદ', th_department: 'વિભાગ', th_area: 'વિસ્તાર', th_priority: 'અગ્રતા', th_worker: 'કામદાર', th_status: 'સ્થિતિ', lbl_recent_activity: 'તાજેતરની પ્રવૃત્તિ', lbl_no_recent_activity: 'કોઈ તાજેતરની પ્રવૃત્તિ નથી', btn_refresh: 'રીફ્રેશ', lbl_worker_leaderboard: 'કામદાર લીડરબોર્ડ', lbl_worker_leaderboard_desc: 'ઉકેલની સંખ્યા અને ઝડપના આધારે ટોચના કામદારો.', lbl_search_worker_placeholder: 'નામ દ્વારા કામદાર શોધો...', lbl_sort_by: 'ક્રમબદ્ધ કરો', lbl_sort_highest_coins: 'સૌથી વધુ સિક્કા', lbl_sort_most_completed: 'સૌથી વધુ પૂર્ણ', lbl_sort_best_rating: 'શ્રેષ્ઠ રેટિંગ', th_rank: 'રેન્ક', th_worker_name: 'કામદારનું નામ', th_completed_works: 'પૂર્ણ કરેલા કાર્યો', th_completion_pct: 'પૂર્ણતા %', th_badge: 'બેજ', lbl_completion: 'પૂર્ણ થયેલ', badge_bronze: 'કાંસ્ય રેન્ક', badge_silver: 'રજત રેન્ક', badge_gold: 'સુવર્ણ રેન્ક', lbl_suspended: 'નિલંબિત', lbl_no_worker_records: 'કોઈ મેળ ખાતા કામદાર રેકોર્ડ મળ્યા નથી.', lbl_slot_open: 'સ્લોટ ખુલ્લો છે', lbl_rank_n_top_performer: 'રેન્ક #{rank} ટોચના પ્રદર્શનકાર', lbl_tasks: 'કાર્યો', lbl_coins: 'સિક્કા', lbl_rating: 'રેટિંગ', lbl_system_analytics: 'સિસ્ટમ વિશ્લેષણ', lbl_system_analytics_desc: 'પ્લેટફોર્મ પ્રદર્શન અને વલણોની વ્યાપક ઝાંખી.', lbl_period: 'સમયગાળો', opt_period_today: 'આજે', opt_period_weekly: 'છેલ્લા ૭ દિવસ', opt_period_monthly: 'છેલ્લા ૩૦ દિવસ', btn_export_pdf: 'PDF નિકાસ કરો', lbl_dept_distribution: 'વિભાગ વિતરણ', lbl_num_complaints: 'ફરિયાદોની સંખ્યા', lbl_resolution_status: 'ઉકેલ સ્થિતિ', lbl_worker_performance: 'કામદાર પ્રદર્શન', lbl_dept_performance: 'વિભાગ પ્રદર્શન', admin_dashboard: 'એડમિન ડેશબોર્ડ', worker_nav_tasks: 'મારા કાર્યો', worker_nav_archive: 'આર્કાઇવ', worker_nav_coins: 'મારા સિક્કા', worker_nav_profile: 'પ્રોફાઇલ', worker_assigned_tasks: 'સોંપાયેલા કાર્યો', worker_task_progress: 'કાર્ય પૂર્ણતા પ્રગતિ', worker_tasks_completed: 'કાર્યો પૂર્ણ થયા', worker_assigned: 'સોંપાયેલ', worker_assigned_map: 'સોંપાયેલ વિસ્તાર નકશો', worker_active_tasks: 'બધા સક્રિય કાર્યો', worker_aura_ai: 'Aura AI સહાયક', worker_aura_desc: 'આ એક AI ચેટબોટ છે જે તમને ફરિયાદ નોંધાવવામાં મદદ કરે છે. સમસ્યાનો ફોટો અપલોડ કરો અને હું તમારા માટે આપમેળે ફરિયાદ મુસદ્દો તૈયાર કરીશ.', worker_select_dept: 'પહેલા વિભાગ પસંદ કરો', worker_upload_photo: 'ફોટો અપલોડ કરો', emergency_hub_title: 'સરકારી સેવાઓ અને કટોકટી હબ', emergency_hub_desc: 'મહત્વપૂર્ણ સંપર્કો અને સેવાઓનો ઝડપી ઉપયોગ.' },
            'bn': { nav_govt_services: 'সরকারি পরিষেবা', nav_notifications: 'বিজ্ঞপ্তি', nav_settings: 'সেটিংস', contact_name: 'নাম', contact_email_phone: 'ইমেল / ফোন', contact_subject: 'বিষয়', contact_message: 'বার্তা / প্রশ্ন', btn_contact_submit: 'প্রশ্ন জমা দিন', settings_title: 'পোর্টাল সেটিংস', settings_theme: 'থিম মোড', settings_lang: 'ভাষা নির্বাচন', settings_notif: 'বিজ্ঞপ্তি সক্ষম করুন', settings_sound: 'শব্দ প্রভাব সক্ষম করুন', settings_location: 'স্বয়ংক্রিয় অবস্থান সক্ষম করুন', btn_save_settings: 'পছন্দগুলি সংরক্ষণ করুন', btn_reset_settings: 'ডিফল্ট নির্ধারণ করুন', theme_light: 'লাইট মোড', theme_dark: 'ডার্ক মোড', theme_system: 'সিস্টেম ডিফল্ট', settings_desc_theme: 'পোর্টাল ইন্টারফেস আপনার স্ক্রিনে কেমন দেখায় তা কাস্টমাইজ করুন', settings_desc_lang: 'আপনার পছন্দের পঠন এবং ভয়েস ভাষা চয়ন করুন', settings_desc_notif: 'রিয়েল-টাইম পুশ সতর্কতা এবং স্থিতি পরিবর্তনগুলি পান', settings_desc_sound: 'ক্রিয়াকলাপ এবং অর্জনের জন্য অডিও প্রতিক্রিয়া প্লে করুন', settings_desc_loc: 'নতুন অভিযোগ দায়ের করার সময় আপনার অবস্থান স্বয়ংক্রিয়ভাবে পূরণ করুন', admin_nav_overview: 'ওভারভিউ', admin_nav_archive: 'আর্কাইভ', admin_nav_leaderboard: 'লিডারবোর্ড', admin_nav_analytics: 'অ্যানালিটিক্স', admin_nav_feedback: 'ফিডব্যাক ও রেটিং', admin_nav_map: 'মানচিত্র ড্যাশবোর্ড', admin_nav_queries: 'যোগাযোগ প্রশ্নাবলী', admin_nav_settings: 'সেটিংস', admin_stat_total: 'মোট', admin_stat_pending: 'মুলতুবি', admin_stat_inprogress: 'চলমান', admin_stat_resolved: 'সমাধান হয়েছে', admin_stat_critical: 'গুরুতর', admin_stat_delayed: 'বিলম্বিত (>৩ দিন)', admin_stat_total_users: 'মোট ব্যবহারকারী', admin_stat_total_workers: 'মোট কর্মী', lbl_recent_complaints: 'সাম্প্রতিক অভিযোগ', btn_view_all: 'সব দেখুন', th_complaint: 'অভিযোগ', th_department: 'বিভাগ', th_area: 'এলাকা', th_priority: 'অগ্রাধিকার', th_worker: 'কর্মী', th_status: 'অবস্থা', lbl_recent_activity: 'সাম্প্রতিক কার্যকলাপ', lbl_no_recent_activity: 'কোনো সাম্প্রতিক কার্যকলাপ নেই', btn_refresh: 'রিফ্রেশ', lbl_worker_leaderboard: 'কর্মী লিডারবোর্ড', lbl_worker_leaderboard_desc: 'সমাধানের সংখ্যা ও গতির ভিত্তিতে শীর্ষ কর্মী।', lbl_search_worker_placeholder: 'নাম দিয়ে কর্মী খুঁজুন...', lbl_sort_by: 'সাজান', lbl_sort_highest_coins: 'সর্বোচ্চ কয়েন', lbl_sort_most_completed: 'সর্বাধিক সম্পন্ন', lbl_sort_best_rating: 'সেরা রেটিং', th_rank: 'র‌্যাংক', th_worker_name: 'কর্মীর নাম', th_completed_works: 'সম্পন্ন কাজ', th_completion_pct: 'সম্পন্ন শতকরা %', th_badge: 'ব্যাজ', lbl_completion: 'সম্পন্ন', badge_bronze: 'ব্রোঞ্জ র‌্যাংক', badge_silver: 'সিলভার র‌্যাংক', badge_gold: 'গোল্ড র‌্যাংক', lbl_suspended: 'স্থগিত', lbl_no_worker_records: 'কোনো কর্মী রেকর্ড পাওয়া যায়নি।', lbl_slot_open: 'স্লট খালি আছে', lbl_rank_n_top_performer: 'র‌্যাংক #{rank} শীর্ষ কর্মী', lbl_tasks: 'কাজ', lbl_coins: 'কয়েন', lbl_rating: 'রেটিং', lbl_system_analytics: 'সিস্টেম বিশ্লেষণ', lbl_system_analytics_desc: 'প্ল্যাটফর্মের পারফরম্যান্স ও ট্রেন্ডের সামগ্রিক চিত্র।', lbl_period: 'সময়কাল', opt_period_today: 'আজ', opt_period_weekly: 'গত ৭ দিন', opt_period_monthly: 'গত ৩০ দিন', btn_export_pdf: 'PDF রপ্তানি', lbl_dept_distribution: 'বিভাগ বন্টন', lbl_num_complaints: 'অভিযোগের সংখ্যা', lbl_resolution_status: 'সমাধান অবস্থা', lbl_worker_performance: 'কর্মীর পারফরম্যান্স', lbl_dept_performance: 'বিভাগের পারফরম্যান্স', admin_dashboard: 'অ্যাডমিন ড্যাশবোর্ড', worker_nav_tasks: 'আমার কাজ', worker_nav_archive: 'আর্কাইভ', worker_nav_coins: 'আমার কয়েন', worker_nav_profile: 'প্রোফাইল', worker_assigned_tasks: 'বরাদ্দ কাজ', worker_task_progress: 'কাজ সম্পন্নের অগ্রগতি', worker_tasks_completed: 'সম্পন্ন কাজ', worker_assigned: 'বরাদ্দকৃত', worker_assigned_map: 'বরাদ্দকৃত এলাকা মানচিত্র', worker_active_tasks: 'সব সক্রিয় কাজ', worker_aura_ai: 'অরা AI সহকারী', worker_aura_desc: 'এটি একটি AI চ্যাটবট যা আপনাকে অভিযোগ জমা দিতে সাহায্য করে। সমস্যার একটি ছবি আপলোড করুন, এবং আমি আপনার জন্য একটি অভিযোগের খসড়া তৈরি করব।', worker_select_dept: 'প্রথমে বিভাগ নির্বাচন করুন', worker_upload_photo: 'ছবি আপলোড করুন', emergency_hub_title: 'সরকারি সেবা ও জরুরি কেন্দ্র', emergency_hub_desc: 'গুরুত্বপূর্ণ যোগাযোগ ও সেবাগুলিতে দ্রুত প্রবেশ।' },
            'as': { nav_govt_services: 'চৰকাৰী সেৱা', nav_notifications: 'জাননী', nav_settings: 'ছেটিংছ', contact_name: 'নাম', contact_email_phone: 'ইমেইল / ফোন', contact_subject: 'বিষয়', contact_message: 'বাৰ্তা / প্ৰশ্ন', btn_contact_submit: 'প্ৰশ্ন দাখিল কৰক', settings_title: 'পৰ্টেল ছেটিংছ', settings_theme: 'থিম মোড', settings_lang: 'ভাষা বাছনি', settings_notif: 'জাননী সক্ৰিয় কৰক', settings_sound: 'শব্দৰ প্ৰভাৱ সক্ৰিয় কৰক', settings_location: 'স্বয়ংক্ৰিয় অৱস্থান সক্ৰিয় কৰক', btn_save_settings: 'পছন্দসমূহ সংৰক্ষণ কৰক', btn_reset_settings: 'ডিফল্ট কৰক', theme_light: 'লাইট মোড', theme_dark: 'ডার্ক মোড', theme_system: 'সিস্টেম ডিফল্ট', settings_desc_theme: 'পৰ্টেল ইন্টাৰফেচ কেনেকৈ দেখা যাব তাৰ বাছনি কৰক', settings_desc_lang: 'আপোনাৰ পছন্দৰ পঢ়া আৰু মাতৰ ভাষা বাছনি কৰক', settings_desc_notif: 'তাত্ক্ষণিক জাননী আৰু স্থিতিৰ সালসলনি লাভ কৰক', settings_desc_sound: 'কাৰ্যসমূহ আৰু সফলতাৰ বাবে শব্দৰ সহাৰি সক্ৰিয় কৰক', settings_desc_loc: 'নতুন অভিযোগ দাখিল কৰাৰ সময়ত আপোনাৰ অৱস্থান স্বয়ংক্ৰিয়ভাৱେ পূৰণ কৰক', admin_nav_overview: 'ওভারভিউ', admin_nav_archive: 'আৰ্কাইভ', admin_nav_leaderboard: 'লীডাৰব’ৰ্ড', admin_nav_analytics: 'বিশ্লেষণ', admin_nav_feedback: 'মতামত আৰু ৰেটিং', admin_nav_map: 'মানচিত্ৰ ড্যাশব’ৰ্ড', admin_nav_queries: 'সম্পৰ্কীয় প্ৰশ্ন', admin_nav_settings: 'ছেটিংছ', admin_stat_total: 'মুঠ', admin_stat_pending: 'পেন্ডিং', admin_stat_inprogress: 'চলমান', admin_stat_resolved: 'সমাধান হৈছে', admin_stat_critical: 'জৰুৰী', admin_stat_delayed: 'বিলম্বিত (>৩ দিন)', admin_stat_total_users: 'মুঠ ব্যৱহাৰকাৰী', admin_stat_total_workers: 'মুঠ কৰ্মচাৰী', lbl_recent_complaints: 'শেহতীয়া অভিযোগ', btn_view_all: 'সকলো চাওক', th_complaint: 'অভিযোগ', th_department: 'বিভাগ', th_area: 'এলেকা', th_priority: 'অগ্ৰাধিকাৰ', th_worker: 'কৰ্মচাৰী', th_status: 'স্থিতি', lbl_recent_activity: 'শেহতীয়া কাৰ্যকলাপ', lbl_no_recent_activity: 'কোনো শেহতীয়া কাৰ্যকলাপ নাই', btn_refresh: 'ৰিফ্ৰেছ', lbl_worker_leaderboard: 'কৰ্মচাৰী লীডাৰব’ৰ্ড', lbl_worker_leaderboard_desc: 'অভিযোগ সমাধানৰ সংখ্যা আৰু গতিৰ ভিত্তিত শীৰ্ষ কৰ্মীসকল।', lbl_search_worker_placeholder: 'নামেৰে কৰ্মচাৰী বিচাৰক...', lbl_sort_by: 'সজাওক', lbl_sort_highest_coins: 'সৰ্বাধিক মুদ্ৰা', lbl_sort_most_completed: 'সৰ্বাধিক সম্পূৰ্ণ', lbl_sort_best_rating: 'শ্ৰেষ্ঠ ৰেটিং', th_rank: 'ৰেংক', th_worker_name: 'কৰ্মচাৰীৰ নাম', th_completed_works: 'সম্পূৰ্ণ হোৱা কাম', th_completion_pct: 'সম্পূৰ্ণ হোৱাৰ হাৰ %', th_badge: 'বেজ', lbl_completion: 'সম্পূৰ্ণ', badge_bronze: 'ব্ৰঞ্জ ৰেংক', badge_silver: 'ছিলভাৰ ৰেংক', badge_gold: 'গ’ল্ড ৰেংক', lbl_suspended: 'স্থগিত', lbl_no_worker_records: 'কোনো কৰ্মচাৰীৰ ৰেকৰ্ড পোৱা নগ’ল।', lbl_slot_open: 'স্লট মুকলি আছে', lbl_rank_n_top_performer: 'ৰেংক #{rank} শীৰ্ষ কৰ্মী', lbl_tasks: 'কামসমূহ', lbl_coins: 'মুদ্ৰা', lbl_rating: 'ৰেটিং', lbl_system_analytics: 'ছিষ্টেম বিশ্লেষণ', lbl_system_analytics_desc: 'প্লেটফৰ্মৰ কাৰ্যক্ষমতা আৰু প্ৰৱণতাৰ সামগ੍ਰিক পৰ্যালোচনা।', lbl_period: 'সময়সীমা', opt_period_today: 'আজি', opt_period_weekly: 'যোৱা ৭ দিন', opt_period_monthly: 'যোৱা ৩০ দিন', btn_export_pdf: 'PDF ৰপ্তানি কৰক', lbl_dept_distribution: 'বিভাগ বিতৰণ', lbl_num_complaints: 'অভিযোগৰ সংখ্যা', lbl_resolution_status: 'সমাধানৰ স্থিতি', lbl_worker_performance: 'কৰ্মচাৰীৰ প্ৰদৰ্শন', lbl_dept_performance: 'বিভাগৰ প্ৰদৰ্শন', admin_dashboard: 'এডমিন ড্যাশব’ৰ্ড', worker_nav_tasks: 'মোৰ কামসমূহ', worker_nav_archive: 'আৰ্কাইভ', worker_nav_coins: 'মোৰ মুদ্ৰা', worker_nav_profile: 'প্ৰফাইল', worker_assigned_tasks: 'আৱন্টিত কামসমূহ', worker_task_progress: 'কাম সম্পূৰ্ণ হোৱাৰ প্ৰগতি', worker_tasks_completed: 'কামসমূহ সম্পূৰ্ণ হ’ল', worker_assigned: 'আৱন্টিত', worker_assigned_map: 'আৱন্টিত এলেকা মানচিত্ৰ', worker_active_tasks: 'সকলো সক্ৰিয় কাম', worker_aura_ai: 'অৰা AI সহায়ক', worker_aura_desc: 'এয়া এটা AI চ্যাটবট যিয়ে আপোনাক অভিযোগ দাখিল কৰাত সহায় কৰে। সমস্যাটোৰ এটা ফটো আপলোড কৰক, মই আপোনাৰ হৈ অভিযোগ প্ৰস্তুত কৰিম।', worker_select_dept: 'প্ৰথমে বিভাগ বাছনি কৰক', worker_upload_photo: 'ফটো আপলোড কৰক', emergency_hub_title: 'চৰকাৰী সেৱা আৰু জৰুৰীকালীন কেন্দ্ৰ', emergency_hub_desc: 'গুৰুত্বপূৰ্ণ যোগাযোগ আৰু সেৱাসমূহৰ তাৎক্ষণিক ব্যৱহাৰ।' },
            'pa': { nav_govt_services: 'ਸਰਕਾਰੀ ਸੇਵਾਵਾਂ', nav_notifications: 'ਨੋਟੀਫਿਕੇਸ਼ਨ', nav_settings: 'ਸੈਟਿੰਗਾਂ', contact_name: 'ਨਾਮ', contact_email_phone: 'ਈਮੇਲ / ਫੋਨ', contact_subject: 'ਵਿਸ਼ਾ', contact_message: 'ਸੰਦੇਸ਼ / ਪ੍ਰਸ਼ਨ', btn_contact_submit: 'ਪ੍ਰਸ਼ਨ ਸਬਮੀਟ ਕਰੋ', settings_title: 'ਪੋਰਟਲ ਸੈਟਿੰਗਾਂ', settings_theme: 'ਥੀਮ ਮੋਡ', settings_lang: 'ਭਾਸ਼ਾ ਦੀ ਚੋਣ', settings_notif: 'ਨੋਟੀਫਿਕੇਸ਼ਨ ਯੋਗ ਕਰੋ', settings_sound: 'ਧੁਨੀ ਪ੍ਰਭਾਵ ਯੋਗ ਕਰੋ', settings_location: 'ਆਟੋ-ਲੋਕੇਸ਼ਨ ਯੋਗ ਕਰੋ', btn_save_settings: 'ਤਰਜੀਹਾਂ ਸੁਰੱਖਿਅਤ ਕਰੋ', btn_reset_settings: 'ਡਿਫੌਲਟ ਤੇ ਰੀਸੈਟ ਕਰੋ', theme_light: 'ਲਾਈਟ ਮੋਡ', theme_dark: 'ਡਾਰਕ ਮੋਡ', theme_system: 'ਸਿਸਟਮ ਡਿਫੌਲਟ', settings_desc_theme: 'ਕਸਟਮਾਈਜ਼ ਕਰੋ ਕਿ ਪੋਰਟਲ ਇੰਟਰਫੇਸ ਤੁਹਾਡੀ ਸਕ੍ਰੀਨ ਤੇ ਕਿਵੇਂ ਦਿਖਾਈ ਦਿੰਦਾ ਹੈ', settings_desc_lang: 'ਆਪਣੀ ਪਸੰਦੀਦਾ ਪੜ੍ਹਨ ਅਤੇ ਆਵਾਜ਼ ਦੀ ਭਾਸ਼ਾ ਚੁਣੋ', settings_desc_notif: 'ਰੀਅਲ-ਤੋਂ ਪੁਸ਼ ਅਲਰਟ ਅਤੇ ਸਥਿਤੀ ਦੇ ਬਦਲਾਅ ਪ੍ਰਾਪत ਕਰੋ', settings_desc_sound: 'ਕਾਰਵਾਈਆਂ ਅਤੇ ਪ੍ਰਾਪਤੀਆਂ ਲਈ ਆਡੀਓ ਫੀਡਬੈਕ ਚਲਾਓ', settings_desc_loc: 'ਨਵੀਂ ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰਦੇ ਸਮੇਂ ਆਪਣਾ ਸਥਾਨ ਆਪਣੇ ਆਪ ਭਰੋ', admin_nav_overview: 'ਸੰਖੇਪ ਜਾਣਕਾਰੀ', admin_nav_archive: 'ਆਰਕਾਈਵ', admin_nav_leaderboard: 'ਲੀਡਰਬੋਰਡ', admin_nav_analytics: 'ਵਿਸ਼ਲੇਸ਼ਣ', admin_nav_feedback: 'ਫੀਡਬੈਕ ਅਤੇ ਰੇਟਿੰਗਾਂ', admin_nav_map: 'ਨਕਸ਼ਾ ਡੈਸ਼ਬੋਰਡ', admin_nav_queries: 'ਸੰਪਰਕ ਸਵਾਲ', admin_nav_settings: 'ਸੈਟਿੰਗਾਂ', admin_stat_total: 'ਕੁੱਲ', admin_stat_pending: 'ਬਕਾਇਆ', admin_stat_inprogress: 'ਚੱਲ ਰਿਹਾ ਹੈ', admin_stat_resolved: 'ਹੱਲ ਹੋ ਗਿਆ', admin_stat_critical: 'ਗੰਭੀਰ', admin_stat_delayed: 'ਦੇਰੀ (>3 ਦਿਨ)', admin_stat_total_users: 'ਕੁੱਲ ਉਪਭੋਗਤਾ', admin_stat_total_workers: 'ਕੁੱਲ ਕਰਮਚਾਰੀ', lbl_recent_complaints: 'ਹਾਲੀਆ ਸ਼ਿਕਾਇਤਾਂ', btn_view_all: 'ਸਭ ਦੇਖੋ', th_complaint: 'ਸ਼ਿਕਾਇਤ', th_department: 'ਵਿਭਾਗ', th_area: 'ਖੇਤਰ', th_priority: 'ਤਰਜੀਹ', th_worker: 'ਕਰਮਚਾਰੀ', th_status: 'ਸਥਿਤੀ', lbl_recent_activity: 'ਹਾਲੀਆ ਸਰਗਰਮੀ', lbl_no_recent_activity: 'ਕੋਈ ਹਾਲੀਆ ਸਰਗਰਮੀ ਨਹੀਂ', btn_refresh: 'ਰੀਫ੍ਰੈਸ਼', lbl_worker_leaderboard: 'ਕਰਮਚਾਰੀ ਲੀਡਰਬੋਰਡ', lbl_worker_leaderboard_desc: 'ਹੱਲ ਦੀ ਗਿਣਤੀ ਅਤੇ ਗਤੀ ਦੇ ਆਧਾਰ ਤੇ ਚੋਟੀ ਦੇ ਕਰਮਚਾਰੀ।', lbl_search_worker_placeholder: 'ਨਾਮ ਦੁਆਰਾ ਕਰਮਚਾਰੀ ਲੱਭੋ...', lbl_sort_by: 'ਤਰਤੀਬ ਦਿਓ', lbl_sort_highest_coins: 'ਸਭ ਤੋਂ ਵੱਧ ਸਿੱਕੇ', lbl_sort_most_completed: 'ਸਭ ਤੋਂ ਵੱਧ ਪੂਰੇ', lbl_sort_best_rating: 'ਸਭ ਤੋਂ ਵਧੀਆ ਰੇਟਿੰਗ', th_rank: 'ਰੈਂਕ', th_worker_name: 'ਕਰਮਚਾਰੀ ਦਾ ਨਾਮ', th_completed_works: 'ਪੂਰੇ ਕੀਤੇ ਕੰਮ', th_completion_pct: 'ਪੂਰਨਤਾ %', th_badge: 'ਬੈਜ', lbl_completion: 'ਪੂਰਾ ਹੋਇਆ', badge_bronze: 'ਕਾਂਸੀ ਰੈਂਕ', badge_silver: 'ਚਾਂਦੀ ਰੈਂਕ', badge_gold: 'ਸੋਨਾ ਰੈਂਕ', lbl_suspended: 'ਮੁਅੱਤਲ', lbl_no_worker_records: 'ਕੋਈ ਮੇਲ ਖਾਂਦਾ ਕਰਮਚਾਰੀ ਰਿਕਾਰਡ ਨਹੀਂ ਮਿਲਿਆ।', lbl_slot_open: 'ਸਲਾਟ ਖਾਲੀ ਹੈ', lbl_rank_n_top_performer: 'ਰੈਂਕ #{rank} ਚੋਟੀ ਦਾ ਪ੍ਰਦਰਸ਼ਨਕਾਰ', lbl_tasks: 'ਕਾਰਜ', lbl_coins: 'ਸਿੱਕੇ', lbl_rating: 'ਰੇਟਿੰਗ', lbl_system_analytics: 'ਸਿਸਟਮ ਵਿਸ਼ਲੇਸ਼ਣ', lbl_system_analytics_desc: 'ਪਲੇਟਫਾਰਮ ਦੇ ਪ੍ਰਦਰਸ਼ਨ ਅਤੇ ਰੁਝਾਨਾਂ ਦੀ ਵਿਆਪਕ ਸਮੀਖਿਆ।', lbl_period: 'ਮਿਆਦ', opt_period_today: 'ਅੱਜ', opt_period_weekly: 'ਪਿਛਲੇ 7 ਦਿਨ', opt_period_monthly: 'ਪਿਛਲੇ 30 ਦਿਨ', btn_export_pdf: 'PDF ਨਿਰਯਾਤ ਕਰੋ', lbl_dept_distribution: 'ਵਿਭਾਗ ਵੰਡ', lbl_num_complaints: 'ਸ਼ਿਕਾਇਤਾਂ ਦੀ ਗਿਣਤੀ', lbl_resolution_status: 'ਹੱਲ ਸਥਿਤੀ', lbl_worker_performance: 'ਕਰਮਚਾਰੀ ਪ੍ਰਦਰਸ਼ਨ', lbl_dept_performance: 'ਵਿਭਾਗ ਪ੍ਰਦਰਸ਼ਨ', admin_dashboard: 'ਐਡਮਿਨ ਡੈਸ਼ਬੋਰਡ', worker_nav_tasks: 'ਮੇਰੇ ਕਾਰਜ', worker_nav_archive: 'ਆਰਕਾਈਵ', worker_nav_coins: 'ਮੇਰੇ ਸਿੱਕੇ', worker_nav_profile: 'ਪ੍ਰੋਫਾਈਲ', worker_assigned_tasks: 'ਸੌਂਪੇ ਗਏ ਕਾਰਜ', worker_task_progress: 'ਕਾਰਜ ਪੂਰਨਤਾ ਦੀ ਪ੍ਰਗਤੀ', worker_tasks_completed: 'ਕਾਰਜ ਪੂਰੇ ਹੋਏ', worker_assigned: 'ਸੌਂਪਿਆ ਗਿਆ', worker_assigned_map: 'ਸੌਂਪੇ ਗਏ ਖੇਤਰ ਦਾ ਨਕਸ਼ਾ', worker_active_tasks: 'ਸਾਰੇ ਸਰਗਰਮ ਕਾਰਜ', worker_aura_ai: 'Aura AI ਸਹਾਇਕ', worker_aura_desc: 'ਇਹ ਇੱਕ AI ਚੈਟਬੋਟ ਹੈ ਜੋ ਤੁਹਾਨੂੰ ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰਨ ਵਿੱਚ ਮਦਦ ਕਰਦਾ ਹੈ। ਸਮੱਸਿਆ ਦੀ ਇੱਕ ਫੋਟੋ ਅਪਲੋਡ ਕਰੋ, ਅਤੇ ਮੈਂ ਤੁਹਾਡੇ ਲਈ ਸ਼ਿਕਾਇਤ ਦਾ ਖਰੜਾ ਤਿਆਰ ਕਰਾਂਗਾ।', worker_select_dept: 'ਪਹਿਲਾਂ ਵਿਭਾਗ ਚੁਣੋ', worker_upload_photo: 'ਫੋਟੋ ਅਪਲੋਡ ਕਰੋ', emergency_hub_title: 'ਸਰਕਾਰੀ ਸੇਵਾਵਾਂ ਅਤੇ ਐਮਰਜੈਂਸੀ ਹੱਬ', emergency_hub_desc: 'ਮਹੱਤਵਪੂਰਨ ਸੰਪਰਕਾਂ ਅਤੇ ਸੇਵਾਵਾਂ ਤੱਕ ਤੁਰੰਤ ਪਹੁੰਚ।' },
            'or': { nav_govt_services: 'ସରକାରୀ ସେବା', nav_notifications: 'ସୂଚନା', nav_settings: 'ସେଟିଂସ୍', contact_name: 'ନାମ', contact_email_phone: 'ଇମେଲ୍ / ଫୋନ୍', contact_subject: 'ବିଷୟ', contact_message: 'ବାର୍ତ୍ତା / ପ୍ରଶ୍ନ', btn_contact_submit: 'ପ୍ରଶ୍ନ ଦାଖଲ କରନ୍ତୁ', settings_title: 'ପୋର୍ଟାଲ୍ ସେଟିଂସ୍', settings_theme: 'ଥିମ୍ ମୋଡ୍', settings_lang: 'ଭାଷା ଚୟନ', settings_notif: 'ସୂଚନା ସକ୍ଷମ କରନ୍ତୁ', settings_sound: 'ଶବ୍ଦ ପ୍ରଭାବ ସକ୍ଷମ କରନ୍ତୁ', settings_location: 'ସ୍ୱୟଂଚାଳିତ ସ୍ଥାନ ସକ୍ଷମ କରନ୍ତୁ', btn_save_settings: 'ପସନ୍ଦ ସଂରକ୍ଷଣ କରନ୍ତୁ', btn_reset_settings: 'ଡିଫଲ୍ଟ କରନ୍ତୁ', theme_light: 'ଲାଇଟ୍ ମୋଡ୍', theme_dark: 'ଡାର୍କ ମୋଡ୍', theme_system: 'ସିଷ୍ଟମ୍ ଡିଫଲ୍ଟ', settings_desc_theme: 'ପୋର୍ଟାଲ୍ ଇଣ୍ଟରଫେସ୍ କିପରି ଦେଖାଯିବ ତାହା କଷ୍ଟମାଇଜ୍ କରନ୍ତು', settings_desc_lang: 'ଆପଣଙ୍କର ପସନ୍ଦର ପଠନ ଏବଂ ସ୍ୱର ଭାଷା ବାଛନ୍ତು', settings_desc_notif: 'ରିଅଲ୍-ଟାଇମ୍ ପୁଶ୍ ଆଲର୍ଟ ଏବଂ ସ୍ଥିତି ପରିବର୍ତ୍ତନ ଗ୍ରହଣ କରନ୍ତୁ', settings_desc_sound: 'କାର୍ଯ୍ୟ ଏବଂ ସଫଳତା ପାଇଁ ଅଡିଓ ପ୍ଲେ କରନ୍ତು', settings_desc_loc: 'ନୂତନ ଅଭିଯୋଗ ଦାଖଲ ସମୟରେ ଆପଣଙ୍କ ସ୍ଥାନ ସ୍ୱୟଂଚାଳିତ ଭାବେ ପୂରଣ କରନ୍ତು', admin_nav_overview: 'ସଂକ୍ଷିପ୍ତ ବିବରଣୀ', admin_nav_archive: 'ଆର୍କାଇଭ୍', admin_nav_leaderboard: 'ଲିଡରବୋର୍ଡ', admin_nav_analytics: 'ବିଶ୍ଳେଷଣ', admin_nav_feedback: 'මତାମତ ଏବଂ ମୂଲ୍ୟାଙ୍କନ', admin_nav_map: 'ମାନଚିତ୍ର ଡ୍ୟାସବୋର୍ଡ', admin_nav_queries: 'ଯୋଗାଯୋଗ ପ୍ରଶ୍ନ', admin_nav_settings: 'ସେଟିଂସ୍', admin_stat_total: 'ମୋଟ୍', admin_stat_pending: 'ବାକି', admin_stat_inprogress: 'ଚାଲୁଅଛି', admin_stat_resolved: 'ସମାଧାନ ହୋଇଛି', admin_stat_critical: 'ଜରୁରୀ', admin_stat_delayed: 'ବିଳମ୍ବିତ (>୩ ଦିନ)', admin_stat_total_users: 'ମୋଟ୍ ବ୍ୟବହାରକାରୀ', admin_stat_total_workers: 'ମୋଟ୍ କର୍ମଚାରୀ', lbl_recent_complaints: 'ସାମ୍ପ୍ରତିକ ଅଭିଯୋଗ', btn_view_all: 'ସବୁ ଦେଖନ୍ତୁ', th_complaint: 'ଅଭିଯୋଗ', th_department: 'ବିଭାଗ', th_area: 'ଅଞ୍ଚଳ', th_priority: 'ପ୍ରାଥମିକତା', th_worker: 'କର୍ମଚାରୀ', th_status: 'ଅବସ୍ଥା', lbl_recent_activity: 'ସାମ୍ପ୍ରତିକ କାର୍ଯ୍ୟକଳାପ', lbl_no_recent_activity: 'କୌଣସି ସାମ୍ପ୍ରତିକ କାର୍ଯ୍ୟକଳାପ ନାହିଁ', btn_refresh: 'ରିଫ୍ରେଶ୍', lbl_worker_leaderboard: 'କର୍ମଚାରୀ ଲିଡରବୋର୍ଡ', lbl_worker_leaderboard_desc: 'ସମାଧାନ ସଂଖ୍ୟା ଏବଂ ଗତି ଆଧାରରେ ଶ୍ରେଷ୍ଠ କର୍ମଚାରୀ।', lbl_search_worker_placeholder: 'ନାମ ଦ୍ୱାରା କର୍ମଚାରୀ ଖୋଜନ୍ତୁ...', lbl_sort_by: 'ସଜାନ୍ତୁ', lbl_sort_highest_coins: 'ସର୍ବାଧିକ ମୁଦ୍ରା', lbl_sort_most_completed: 'ସର୍ବାଧିକ ସମ୍ପୂର୍ଣ୍ଣ', lbl_sort_best_rating: 'ସର୍ବୋତ୍ତମ ମୂଲ୍ୟାଙ୍କନ', th_rank: 'ରେଙ୍କ', th_worker_name: 'କର୍ମଚାରୀଙ୍କ ନାମ', th_completed_works: 'ସମ୍ପୂର୍ଣ୍ଣ କାର୍ଯ୍ୟ', th_completion_pct: 'ସମ୍ପୂର୍ଣ୍ଣ ପ୍ରତିଶତ %', th_badge: 'ବ୍ୟାଜ୍', lbl_completion: 'ସମ୍ପୂର୍ଣ୍ଣ', badge_bronze: 'କାଂସ୍ୟ ରେଙ୍କ', badge_silver: 'ରୌପ୍ୟ ରେଙ୍କ', badge_gold: 'ସ୍ୱର୍ଣ୍ଣ ରେଙ୍କ', lbl_suspended: 'ନିଲମ୍ବିତ', lbl_no_worker_records: 'କୌଣସି କର୍ମଚାରୀ ରେକର୍ଡ ମିଳିଲା ନାହିଁ।', lbl_slot_open: 'ସ୍ଲଟ୍ ଖୋଲା ଅଛି', lbl_rank_n_top_performer: 'ରେଙ୍କ #{rank} ଶ୍ରେଷ୍ଠ କର୍ମଚାରୀ', lbl_tasks: 'କାର୍ଯ୍ୟ', lbl_coins: 'ମୁଦ୍ରା', lbl_rating: 'ମୂଲ୍ୟାଙ୍କନ', lbl_system_analytics: 'ସିଷ୍ଟମ୍ ବିଶ୍ଳେଷଣ', lbl_system_analytics_desc: 'ପ୍ଲାଟଫର୍ମ କାର୍ଯ୍ୟଦକ୍ଷତା ଏବଂ ଧାରାର ଏକ ସାମଗ୍ରିକ ସମୀକ୍ଷା।', lbl_period: 'ଅବଧି', opt_period_today: 'ଆଜି', opt_period_weekly: 'ବିଗତ ୭ ଦିନ', opt_period_monthly: 'ବିଗତ ୩୦ ଦିନ', btn_export_pdf: 'PDF ରପ୍ତାନି', lbl_dept_distribution: 'ବିଭାଗ ବଣ୍ଟନ', lbl_num_complaints: 'ଅଭିଯୋਗ ସଂଖ୍ୟା', lbl_resolution_status: 'ସମାଧାନର ଅବସ୍ଥା', lbl_worker_performance: 'କର୍ମଚାରୀଙ୍କ ପ୍ରଦର୍ଶନ', lbl_dept_performance: 'ବିଭାଗର ପ୍ରଦର୍ଶନ', admin_dashboard: 'ଆଡମିନ ଡ୍ୟାସବୋର୍ଡ', worker_nav_tasks: 'ମୋର କାର୍ଯ୍ୟ', worker_nav_archive: 'ଆର୍କାଇଭ୍', worker_nav_coins: 'ମୋର ମୁଦ୍ରା', worker_nav_profile: 'ପ୍ରୋଫାଇଲ୍', worker_assigned_tasks: 'ଆବଣ୍ଟିତ କାର୍ଯ୍ୟ', worker_task_progress: 'କାର୍ଯ୍ୟ ସମ୍ପୂର୍ଣ୍ଣର ଅଗ୍ରଗତି', worker_tasks_completed: 'କାର୍ଯ୍ୟ ସମ୍ପୂର୍ଣ୍ଣ ହେଲା', worker_assigned: 'ଆବଣ୍ଟିତ', worker_assigned_map: 'ଆବଣ୍ଟିତ ଅଞ୍ଚଳ ମାନଚିତ୍ର', worker_active_tasks: 'ସମସ୍ତ ସକ୍ରିୟ କାର୍ଯ୍ୟ', worker_aura_ai: 'ଅରା AI ସହାୟକ', worker_aura_desc: 'ଏହା ଏକ AI ଚାଟବଟ୍ ଯାହା ଆପଣଙ୍କୁ ଅଭିଯୋਗ ଦାଖଲ କରିବାରେ ସାହାଯ୍ୟ କରେ। ସମସ୍ୟାର ଏକ ଫଟୋ ଅପଲୋଡ୍ କରନ୍ତୁ, ଏବଂ ମୁଁ ଆପଣଙ୍କ ପାଇଁ ସ୍ୱୟଂଚାଳିତ ଭାବରେ ଅଭିଯୋਗ ପ୍ରସ୍ତուତ କରିବି।', worker_select_dept: 'ପ୍ରଥମେ ବିଭାଗ ଚୟନ କରନ୍ତୁ', worker_upload_photo: 'ଫଟୋ ଅପଲୋଡ୍ କରନ୍ତୁ', emergency_hub_title: 'ସରକାରୀ ସେବା ଏବଂ ଜରୁରୀକାଳୀନ କେନ୍ଦ୍ର', emergency_hub_desc: 'ଗୁରୁତ୍ୱପୂର୍ଣ୍ଣ ଯୋଗାଯୋଗ ଏବଂ ସେବାଗୁଡିକର ତୁରନ୍ତ ବ୍ୟବହାର।' }
        };

        if (customLangsData[lang]) {
            Object.assign(i18n[lang], customLangsData[lang]);
        }
    });
})();
// --- END PATCH ---
const btnLang = document.getElementById('btn-lang-toggle');
    if (btnLang) {
        btnLang.addEventListener('change', (e) => {
            const nextLang = e.target.value;
            if (window.SettingsManager) {
                const prefs = window.SettingsManager.preferences;
                prefs.lang = nextLang;
                window.SettingsManager.saveAll(prefs);
            } else {
                window.currentLang = nextLang;
                applyTranslations();
            }
        });
    }

    // Sidebar Navigation
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            // Find parent nav to scope active class removal
            const nav = e.currentTarget.closest('nav');
            nav.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
            const target = e.currentTarget;
            target.classList.add('active');

            // Hide all views, show target
            document.querySelectorAll('.view-panel').forEach(v => v.classList.add('hidden'));
            const viewTarget = document.getElementById(target.dataset.target);
            if (viewTarget) {
                if (target.dataset.target === 'user-settings') {
                    const targetContainer = e.currentTarget.closest('.dashboard-layout').querySelector('.dashboard-content, .main-content');
                    if (targetContainer && viewTarget.parentElement !== targetContainer) {
                        targetContainer.appendChild(viewTarget);
                    }
                }
                viewTarget.classList.remove('hidden');
            }

            if (target.dataset.target === 'admin-leaderboard') {
                renderLeaderboard();
            }
            if (target.dataset.target === 'admin-feedback') {
                if (typeof renderAdminFeedback === 'function') renderAdminFeedback();
            }
            if (target.dataset.target === 'admin-queries') {
                if (typeof renderAdminQueries === 'function') renderAdminQueries();
            }
            if (target.dataset.target === 'admin-map-dashboard') {
                if (typeof renderAdminMapDashboard === 'function') renderAdminMapDashboard();
            }

            // Toggle chatbot visibility
            const chatbotFab = document.getElementById('chatbot-fab');
            if (chatbotFab) {
                if (target.dataset.target === 'user-submit') {
                    chatbotFab.classList.remove('hidden');
                } else {
                    chatbotFab.classList.add('hidden');
                    const chatbotModal = document.getElementById('chatbot-modal');
                    if (chatbotModal) chatbotModal.classList.add('hidden');
                }
            }

            // Refresh specific views
            if (target.dataset.target === 'user-track') renderUserComplaints();
            if (target.dataset.target === 'user-notifications') populateNotifications();
            if (target.dataset.target === 'admin-overview') {
                updateAdminStats();
                renderAdminComplaints();
                renderRecentComplaintsTable();
                renderActivityFeed();
            }
            if (target.dataset.target === 'admin-archive') renderAdminArchive();
            if (target.dataset.target === 'admin-worker-messages' && typeof renderAdminWorkerMessages === 'function') renderAdminWorkerMessages();
            if (target.dataset.target === 'admin-analytics') renderAdvancedAnalytics();
            if (target.dataset.target === 'admin-feedback') {
                if (typeof renderAdminFeedback === 'function') renderAdminFeedback();
            }

            // Fix blank maps
            setTimeout(() => {
                if (typeof submitMap !== 'undefined' && submitMap) submitMap.invalidateSize();
                if (typeof adminMap !== 'undefined' && adminMap) adminMap.invalidateSize();
                if (target.dataset.target === 'user-submit') initMap();
                if (target.dataset.target === 'admin-overview') initAdminMap();
            }, 300);
        });
    });

    // Admin Refresh
    const btnAdminRefresh = document.getElementById('btn-admin-refresh');
    if (btnAdminRefresh) {
        btnAdminRefresh.addEventListener('click', (e) => {
            const icon = e.currentTarget.querySelector('.material-icons-outlined');
            if (icon) {
                icon.classList.add('spin-icon');
                setTimeout(() => icon.classList.remove('spin-icon'), 500);
            }
            renderAdminComplaints();
            updateAdminStats();
            showToast('Data refreshed', 'info');
        });
    }

    // Export PDF Analytics
    const btnExportAnalytics = document.getElementById('btn-export-analytics');
    if (btnExportAnalytics) {
        btnExportAnalytics.addEventListener('click', () => {
            const sidebar = document.querySelector('.sidebar');
            const adminControls = document.querySelector('.admin-controls');
            if (sidebar) sidebar.style.display = 'none';
            if (adminControls) adminControls.style.display = 'none';
            btnExportAnalytics.style.display = 'none';
            window.print();
            if (sidebar) sidebar.style.display = '';
            if (adminControls) adminControls.style.display = '';
            btnExportAnalytics.style.display = '';
        });
    }

    // Profile Detect Location
    const btnLoc = document.getElementById('btn-detect-loc');
    if (btnLoc) {
        btnLoc.addEventListener('click', () => {
            btnLoc.innerHTML = '<span class="material-icons-outlined">hourglass_empty</span>';
            if ("geolocation" in navigator) {
                navigator.geolocation.getCurrentPosition(position => {
                    const lat = position.coords.latitude;
                    const lng = position.coords.longitude;
                    document.getElementById('profile-address').value = `GPS: ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
                    btnLoc.innerHTML = '<span class="material-icons-outlined">my_location</span> Detect';
                    showToast('Location detected successfully', 'success');
                }, () => {
                    btnLoc.innerHTML = '<span class="material-icons-outlined">my_location</span> Detect';
                    showToast("Location access denied.", "error");
                });
            } else {
                btnLoc.innerHTML = '<span class="material-icons-outlined">my_location</span> Detect';
                showToast("Geolocation not supported.", "error");
            }
        });
    }

    // Profile Edit Mode Toggle
    const btnEditUserProf = document.getElementById('btn-edit-user-profile');
    if (btnEditUserProf) {
        btnEditUserProf.addEventListener('click', () => {
            document.querySelectorAll('#profile-form input, #profile-form select').forEach(el => el.disabled = false);
            btnEditUserProf.classList.add('hidden');
            document.getElementById('btn-save-user-profile').classList.remove('hidden');
            const locBtn = document.getElementById('btn-detect-loc');
            if(locBtn) locBtn.classList.remove('hidden');
        });
    }

    const btnEditWorkerProf = document.getElementById('btn-edit-worker-profile');
    if (btnEditWorkerProf) {
        btnEditWorkerProf.addEventListener('click', () => {
            document.querySelectorAll('#worker-profile-form input, #worker-profile-form select').forEach(el => el.disabled = false);
            btnEditWorkerProf.classList.add('hidden');
            document.getElementById('btn-save-worker-profile').classList.remove('hidden');
        });
    }

    // Profile Form Save
    const profileForm = document.getElementById('profile-form');
    if (profileForm) {
        profileForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (!validateForm('profile-form')) {
                showToast(i18n[currentLang].err_profile || 'Please fix the errors in your profile', 'error');
                return;
            }
            if (currentUser) {
                currentUser.profile = {
                    name: document.getElementById('profile-name').value,
                    phone: document.getElementById('profile-phone').value,
                    email: document.getElementById('profile-email').value,
                    address: document.getElementById('profile-address').value,
                    state: document.getElementById('profile-state').value,
                    pincode: document.getElementById('profile-pincode').value,
                    gender: document.querySelector('input[name="profile-gender"]:checked') ? document.querySelector('input[name="profile-gender"]:checked').value : ''
                };
                aura_users[currentUser.username] = currentUser.profile;
                localStorage.setItem('aura_users', JSON.stringify(aura_users));
                
                if (typeof db !== 'undefined') {
                    db.collection('users').doc(currentUser.username).set(currentUser.profile, { merge: true })
                        .catch(err => console.error("Firebase error saving profile:", err));
                }
            }
            showToast('Profile saved successfully!', 'success');
            
            // Switch back to disabled view
            document.querySelectorAll('#profile-form input, #profile-form select').forEach(el => el.disabled = true);
            document.getElementById('btn-save-user-profile').classList.add('hidden');
            const locBtn = document.getElementById('btn-detect-loc');
            if(locBtn) locBtn.classList.add('hidden');
            if (btnEditUserProf) btnEditUserProf.classList.remove('hidden');
        });
    }

    // Worker Profile Form Save
    const workerProfileForm = document.getElementById('worker-profile-form');
    if (workerProfileForm) {
        workerProfileForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (!validateForm('worker-profile-form')) {
                showToast(i18n[currentLang].err_worker || 'Please fix the errors in your worker profile', 'error');
                return;
            }
            if (currentUser) {
                currentUser.profile = {
                    name: document.getElementById('worker-profile-name').value,
                    phone: document.getElementById('worker-profile-phone').value,
                    email: document.getElementById('worker-profile-email').value,
                    address: document.getElementById('worker-profile-address').value,
                    state: document.getElementById('worker-profile-state').value,
                    pincode: document.getElementById('worker-profile-pincode').value,
                    gender: document.querySelector('input[name="worker-profile-gender"]:checked') ? document.querySelector('input[name="worker-profile-gender"]:checked').value : ''
                };
                aura_users[currentUser.username] = currentUser.profile;
                localStorage.setItem('aura_users', JSON.stringify(aura_users));

                if (typeof db !== 'undefined') {
                    db.collection('users').doc(currentUser.username).set(currentUser.profile, { merge: true })
                        .catch(err => console.error("Firebase error saving worker profile:", err));
                }
            }
            showToast('Worker profile saved successfully!', 'success');

            // Switch back to disabled view
            document.querySelectorAll('#worker-profile-form input, #worker-profile-form select').forEach(el => el.disabled = true);
            document.getElementById('btn-save-worker-profile').classList.add('hidden');
            if (btnEditWorkerProf) btnEditWorkerProf.classList.remove('hidden');
        });
    }

    // Auto-detect Priority
    const complaintText = document.getElementById('complaint-text');
    if (complaintText) {
        complaintText.addEventListener('input', (e) => {
            const val = e.target.value.toLowerCase();
            const criticalWords = ['fire', 'blood', 'accident', 'dying', 'emergency', 'death', 'theft', 'robbery', 'danger'];
            const highWords = ['water leak', 'power cut', 'no power', 'broken pipe', 'transformer spark'];
            
            const prioritySelect = document.getElementById('complaint-priority');
            if (prioritySelect && !prioritySelect.dataset.userModified) {
                if (criticalWords.some(w => val.includes(w))) {
                    prioritySelect.value = 'Urgent';
                    validateField(prioritySelect);
                } else if (highWords.some(w => val.includes(w))) {
                    prioritySelect.value = 'High';
                    validateField(prioritySelect);
                }
            }
        });
        
        const prioritySelect = document.getElementById('complaint-priority');
        if (prioritySelect) {
            prioritySelect.addEventListener('change', () => {
                prioritySelect.dataset.userModified = 'true';
            });
        }
    }

    // Copy ID Global Listener
    document.addEventListener('click', (e) => {
        const copyBtn = e.target.closest('.copy-id-btn');
        if (copyBtn) {
            navigator.clipboard.writeText(copyBtn.dataset.id).then(() => {
                showToast('Complaint ID copied!', 'success');
            });
        }
    });

    // Copy Mobile Global Listener
    document.addEventListener('click', (e) => {
        const copyBtn = e.target.closest('.copy-mobile-btn');
        if (copyBtn) {
            navigator.clipboard.writeText(copyBtn.dataset.mobile).then(() => {
                showToast('Mobile number copied!', 'success');
            });
        }
    });

    // Delete Complaint Global Listener
    document.addEventListener('click', (e) => {
        const delBtn = e.target.closest('.delete-btn');
        if (delBtn) {
            const id = delBtn.dataset.id;
            if (confirm('Are you sure you want to delete this complaint?')) {
                complaints = complaints.filter(c => c.id !== id);
                saveComplaints();
                renderUserComplaints();
                if (userRole === 'admin') {
                    renderAdminComplaints();
                    renderAdminArchive();
                    updateAdminStats();
                }
                showToast(i18n[currentLang].btn_delete + ' success', 'success');
            }
        }
    });

    // Complaint Submission
    document.getElementById('complaint-form').addEventListener('submit', handleComplaintSubmit);
    
    const contactForm = document.getElementById('contact-us-form');
    if (contactForm) {
        contactForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('contact-name').value.trim();
            const emailPhone = document.getElementById('contact-email-phone').value.trim();
            const subject = document.getElementById('contact-subject').value.trim();
            const message = document.getElementById('contact-message').value.trim();
            
            if (!name || !emailPhone || !subject || !message) {
                showToast(i18n[currentLang].err_required || 'This field is required', 'error');
                return;
            }
            
            const newContact = {
                id: 'MSG-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000),
                name,
                emailPhone,
                subject,
                message,
                timestamp: new Date().toISOString(),
                status: 'New',
                user: currentUser ? currentUser.username : 'Anonymous'
            };
            
            contacts.unshift(newContact);
            saveContacts();
            
            contactForm.reset();
            showToast(i18n[currentLang].msg_contact_success || 'Your query has been submitted successfully.', 'success');
            
            if (typeof renderAdminFeedback === 'function') {
                renderAdminFeedback();
            }
            if (typeof renderUserQueries === 'function') {
                renderUserQueries();
            }
        });
    }

    // File upload texts
    document.getElementById('complaint-image').addEventListener('change', (e) => {
        const file = e.target.files[0];
        document.getElementById('upload-status-img').textContent = file ? file.name : 'No image';
        if (file) {
            extractLocationFromImage(file);
        }
    });
    document.getElementById('complaint-video').addEventListener('change', (e) => {
        document.getElementById('upload-status-vid').textContent = e.target.files[0] ? e.target.files[0].name : 'No video';
    });

    // Analytics Timeframe Refresh
    const analyticsTimeframe = document.getElementById('analytics-timeframe');
    if (analyticsTimeframe) {
        analyticsTimeframe.addEventListener('change', renderAdvancedAnalytics);
    }

    // Speech to Text
    setupSpeechRecognition();

    // Admin Filters (Elements removed in previous versions, keeping logic for reference if needed)
    /*
    const filterDept = document.getElementById('filter-dept');
    if (filterDept) filterDept.addEventListener('change', renderAdminComplaints);
    const filterStatus = document.getElementById('filter-status');
    if (filterStatus) filterStatus.addEventListener('change', renderAdminComplaints);

    document.querySelectorAll('.dept-card').forEach(card => {
        card.addEventListener('click', (e) => {
            const dept = e.currentTarget.dataset.dept;
            const selectDept = document.getElementById('filter-dept');
            if (selectDept) {
                // Ensure value exists in dropdown, else default to All
                const optionExists = Array.from(selectDept.options).some(opt => opt.value === dept);
                selectDept.value = optionExists ? dept : 'All';
                renderAdminComplaints();
                
                // Highlight active card
                document.querySelectorAll('.dept-card').forEach(c => c.style.border = 'none');
                e.currentTarget.style.border = '2px solid var(--primary)';
                e.currentTarget.style.borderRadius = '12px';
            }
        });
    });
    */

    // Modal Close
    document.getElementById('close-modal').addEventListener('click', () => {
        document.getElementById('admin-modal').classList.add('hidden');
    });

    // Track Search
    document.getElementById('btn-track-search').addEventListener('click', () => {
        const query = document.getElementById('track-id-input').value.trim();
        renderUserComplaints(query);
    });

    // Notifications
    document.getElementById('btn-notifications').addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('notif-dot').classList.add('hidden');
        const notifDropdown = document.getElementById('notif-dropdown');
        if (notifDropdown) {
            notifDropdown.classList.toggle('hidden');
            if (!notifDropdown.classList.contains('hidden')) {
                populateNotifications();
            }
        }
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('#btn-notifications') && !e.target.closest('#notif-dropdown')) {
            const dropdown = document.getElementById('notif-dropdown');
            if (dropdown) dropdown.classList.add('hidden');
        }
    });

    // Custom Department Toggle
    const deptSelect = document.getElementById('complaint-department');
    if (deptSelect) {
        deptSelect.addEventListener('change', (e) => {
            const customGroup = document.getElementById('custom-dept-group');
            if (e.target.value === 'Other') {
                customGroup.classList.remove('hidden');
                document.getElementById('custom-department').required = true;
            } else {
                customGroup.classList.add('hidden');
                document.getElementById('custom-department').required = false;
                document.getElementById('custom-department').value = '';
            }
        });
    }

    // Chatbot Event Listeners
    const chatbotFab = document.getElementById('chatbot-fab');
    const chatbotModal = document.getElementById('chatbot-modal');
    const closeChatbotModal = document.getElementById('close-chatbot-modal');
    const chatbotFileInput = document.getElementById('chatbot-file-input');
    const chatbotDeptSelect = document.getElementById('chatbot-department-select');
    const chatbotUploadSection = document.getElementById('chatbot-upload-section');
    const chatbotActionSection = document.getElementById('chatbot-action-section');
    const chatbotMessages = document.getElementById('chatbot-messages');
    const btnChatbotApprove = document.getElementById('btn-chatbot-approve');
    const btnChatbotRetry = document.getElementById('btn-chatbot-retry');
    
    let chatbotDraft = null;

    if (chatbotFab && chatbotModal) {
        chatbotFab.addEventListener('click', () => {
            chatbotModal.classList.remove('hidden');
        });

        closeChatbotModal.addEventListener('click', () => {
            chatbotModal.classList.add('hidden');
        });

        chatbotFileInput.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            const dept = chatbotDeptSelect.value;

            if (!dept) {
                showToast(i18n[currentLang].select_dept || 'Please select a department first.', 'warning');
                e.target.value = '';
                return;
            }

            if (!file) return;

            // 1. Show User Message with image
            const b64 = await fileToBase64(file);
            const userMsg = document.createElement('div');
            userMsg.className = 'chat-msg user';
            userMsg.style.cssText = 'align-self: flex-end; background: var(--primary); color: white; padding: 10px 14px; border-radius: 12px; border-bottom-right-radius: 2px; max-width: 85%; font-size: 0.9rem;';
            userMsg.innerHTML = `<div style="font-weight:bold; margin-bottom:4px;">[${dept}]</div><img src="${b64}" style="max-width:100%; border-radius:8px; margin-top:4px;">`;
            chatbotMessages.appendChild(userMsg);
            chatbotMessages.scrollTop = chatbotMessages.scrollHeight;

            // 2. Hide upload, show loading state
            chatbotUploadSection.classList.add('hidden');
            
            const typingMsg = document.createElement('div');
            typingMsg.className = 'chat-msg ai';
            typingMsg.style.cssText = 'align-self: flex-start; background: var(--glass-bg); padding: 10px 14px; border-radius: 12px; border-bottom-left-radius: 2px; max-width: 85%; font-size: 0.9rem; border: 1px solid var(--border); font-style: italic; color: var(--text-muted);';
            typingMsg.textContent = currentLang === 'hi' ? 'छवि का विश्लेषण किया जा रहा है...' : (currentLang === 'ta' ? 'படத்தை பகுப்பாய்வு செய்கிறது...' : (currentLang === 'ml' ? 'ചിത്രം വിശകലനം ചെയ്യുന്നു...' : (currentLang === 'kn' ? 'ಚಿತ್ರವನ್ನು ವಿಶ್ಲೇಷಿಸಲಾಗುತ್ತಿದೆ...' : 'Analyzing image...')));
            chatbotMessages.appendChild(typingMsg);
            chatbotMessages.scrollTop = chatbotMessages.scrollHeight;

            // 3. Mock AI processing
            await new Promise(r => setTimeout(r, 1500));
            
            // Generate description
            let desc = '';
            if (currentLang === 'hi') {
                desc = `मैंने प्रदान की गई छवि से ${dept} से संबंधित एक समस्या का पता लगाया है। जनता को आगे की असुविधा से बचाने के लिए तत्काल ध्यान देने की आवश्यकता है।`;
            } else if (currentLang === 'ta') {
                desc = `வழங்கப்பட்ட படத்திலிருந்து ${dept} தொடர்பான ஒரு பிரச்சனையை நான் கண்டறிந்துள்ளேன். பொதுமக்களுக்கு மேலும் சிரமத்தை தவிர்க்க உடனடியாக கவனிக்கப்பட வேண்டும்.`;
            } else if (currentLang === 'ml') {
                desc = `നൽകിയ ചിത്രത്തിൽ നിന്ന് ${dept} മായി ബന്ധപ്പെട്ട ഒരു പ്രശ്നം ഞാൻ കണ്ടെത്തി. പൊതുജനങ്ങൾക്ക് കൂടുതൽ ബുദ്ധിമുട്ട് ഒഴിവാക്കാൻ അടിയന്തര ശ്രദ്ധ ആവശ്യമാണ്.`;
            } else if (currentLang === 'kn') {
                desc = `ಒದಗಿಸಿದ ಚಿತ್ರದಿಂದ ${dept} ಗೆ ಸಂಬಂಧಿಸಿದ ಸಮಸ್ಯೆಯನ್ನು ನಾನು ಪತ್ತೆಹಚ್ಚಿದ್ದೇನೆ. ಸಾರ್ವಜನಿಕರಿಗೆ ಮತ್ತಷ್ಟು ಅನಾನುಕೂಲತೆಯನ್ನು ತಡೆಗಟ್ಟಲು ತಕ್ಷಣದ ಗಮನದ ಅಗತ್ಯವಿದೆ.`;
            } else {
                desc = `I have detected an issue related to ${dept} from the provided image. Needs immediate attention to prevent further inconvenience to the public.`;
            }
            
            chatbotDraft = {
                department: dept,
                text: desc,
                userPhoto: b64,
                urgency: currentLang === 'hi' ? 'उच्च' : (currentLang === 'ta' ? 'அதிகம்' : (currentLang === 'ml' ? 'ഉയർന്നത്' : (currentLang === 'kn' ? 'ಹೆಚ್ಚು' : 'High'))),
                lat: document.getElementById('complaint-lat').value || '',
                lng: document.getElementById('complaint-lng').value || '',
                location: document.getElementById('complaint-location').value
            };

            if (currentLang === 'hi') {
                typingMsg.textContent = `विश्लेषण पूर्ण!\nड्राफ्ट की गई शिकायत: "${desc}"\nतत्कालता: ${chatbotDraft.urgency}\n\nक्या आप इसे सबमिट करना चाहते हैं?`;
            } else if (currentLang === 'ta') {
                typingMsg.textContent = `பகுப்பாய்வு முடிந்தது!\nவரைவுப் புகார்: "${desc}"\nஅவசரம்: ${chatbotDraft.urgency}\n\nஇதைச் சமர்ப்பிக்க விரும்புகிறீர்களா?`;
            } else if (currentLang === 'ml') {
                typingMsg.textContent = `വിശകലനം പൂർത്തിയായി!\nഡ്രാഫ്റ്റ് ചെയ്ത പരാതി: "${desc}"\nഅടിയന്തിരാവസ്ഥ: ${chatbotDraft.urgency}\n\nനിങ്ങൾക്ക് ഇത് സമർപ്പിക്കണോ?`;
            } else if (currentLang === 'kn') {
                typingMsg.textContent = `ವಿಶ್ಲೇಷಣೆ ಪೂರ್ಣಗೊಂಡಿದೆ!\nಕರಡು ದೂರು: "${desc}"\nತುರ್ತು: ${chatbotDraft.urgency}\n\nನೀವು ಇದನ್ನು ಸಲ್ಲಿಸಲು ಬಯಸುವಿರಾ?`;
            } else {
                typingMsg.textContent = `Analysis Complete!\nDrafted Complaint: "${desc}"\nUrgency: ${chatbotDraft.urgency}\n\nDo you want to submit this?`;
            }
            typingMsg.style.fontStyle = 'normal';
            typingMsg.style.color = 'var(--text)';
            typingMsg.style.whiteSpace = 'pre-wrap';
            chatbotMessages.scrollTop = chatbotMessages.scrollHeight;

            chatbotActionSection.classList.remove('hidden');
        });

        // Duplicate chatbot approve listener removed

        btnChatbotRetry.addEventListener('click', () => {
            resetChatbot();
            const retryMsg = document.createElement('div');
            retryMsg.className = 'chat-msg ai';
            retryMsg.style.cssText = 'align-self: flex-start; background: var(--glass-bg); padding: 10px 14px; border-radius: 12px; border-bottom-left-radius: 2px; max-width: 85%; font-size: 0.9rem; border: 1px solid var(--border);';
            retryMsg.textContent = currentLang === 'hi' ? 'ठीक है, आइए फिर से प्रयास करें। कृपया एक विभाग चुनें और एक फोटो अपलोड करें।' : (currentLang === 'ta' ? 'சரி, மீண்டும் முயற்சிப்போம். தயவுசெய்து ஒரு துறையைத் தேர்ந்தெடுத்து ஒரு புகைப்படத்தைப் பதிவேற்றவும்.' : (currentLang === 'ml' ? 'ശരി, നമുക്ക് വീണ്ടും ശ്രമിക്കാം. ദയവായി ഒരു വകുപ്പ് തിരഞ്ഞെടുത്ത് ഒരു ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക.' : (currentLang === 'kn' ? 'ಸರಿ, ಮತ್ತೆ ಪ್ರಯತ್ನಿಸೋಣ. ದಯವಿಟ್ಟು ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ ಮತ್ತು ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.' : 'Okay, let\'s try again. Please select a department and upload a photo.')));
            chatbotMessages.appendChild(retryMsg);
            chatbotMessages.scrollTop = chatbotMessages.scrollHeight;
        });

        function resetChatbot() {
            chatbotDraft = null;
            chatbotFileInput.value = '';
            chatbotDeptSelect.value = '';
            chatbotUploadSection.classList.remove('hidden');
            chatbotActionSection.classList.add('hidden');
        }
    }
}


function populateProfileForms() {
    if (currentUser && currentUser.profile) {
        const pName = document.getElementById('profile-name');
        if (pName) pName.value = currentUser.profile.name || '';
        const pPhone = document.getElementById('profile-phone');
        if (pPhone) pPhone.value = currentUser.profile.phone || '';
        const pEmail = document.getElementById('profile-email');
        if (pEmail) pEmail.value = currentUser.profile.email || '';
        const pAddr = document.getElementById('profile-address');
        if (pAddr) pAddr.value = currentUser.profile.address || '';
        const pState = document.getElementById('profile-state');
        if (pState) pState.value = currentUser.profile.state || '';
        const pPin = document.getElementById('profile-pincode');
        if (pPin) pPin.value = currentUser.profile.pincode || '';
        if (currentUser.profile.gender) {
            const r = document.querySelector(`input[name="profile-gender"][value="${currentUser.profile.gender}"]`);
            if(r) r.checked = true;
        }

        const wName = document.getElementById('worker-profile-name');
        if (wName) wName.value = currentUser.profile.name || '';
        const wPhone = document.getElementById('worker-profile-phone');
        if (wPhone) wPhone.value = currentUser.profile.phone || '';
        const wEmail = document.getElementById('worker-profile-email');
        if (wEmail) wEmail.value = currentUser.profile.email || '';
        const wAddr = document.getElementById('worker-profile-address');
        if (wAddr) wAddr.value = currentUser.profile.address || '';
        const wState = document.getElementById('worker-profile-state');
        if (wState) wState.value = currentUser.profile.state || '';
        const wPin = document.getElementById('worker-profile-pincode');
        if (wPin) wPin.value = currentUser.profile.pincode || '';
        if (currentUser.profile.gender) {
            const r = document.querySelector(`input[name="worker-profile-gender"][value="${currentUser.profile.gender}"]`);
            if(r) r.checked = true;
        }
    }
}

function createNotification(username, message) {
    if (!username) return;
    if (!aura_users[username]) aura_users[username] = {};
    if (!aura_users[username].notifications) aura_users[username].notifications = [];
    
    aura_users[username].notifications.unshift({
        message,
        timestamp: new Date().toISOString(),
        read: false
    });
    
    localStorage.setItem('aura_users', JSON.stringify(aura_users));
    if (typeof db !== 'undefined') {
        db.collection('users').doc(username).set({ notifications: aura_users[username].notifications }, { merge: true })
            .catch(err => console.error("Firebase error saving notification:", err));
    }
}

function populateNotifications() {
    const list = document.getElementById('notif-list');
    const userList = document.getElementById('user-notifications-list');
    
    if (list) list.innerHTML = '';
    if (userList) userList.innerHTML = '';
    
    // Helper function to append to both lists
    const appendNotif = (html, isRead) => {
        const div = document.createElement('div');
        div.className = `notif-item ${isRead ? 'read' : 'unread'}`;
        div.innerHTML = html;
        if (list) list.appendChild(div);
        
        if (userList) {
            const divClone = document.createElement('div');
            divClone.className = `notif-item ${isRead ? 'read' : 'unread'}`;
            divClone.innerHTML = html;
            userList.appendChild(divClone);
        }
    };

    const appendEmpty = () => {
        const msg = '<div style="padding:8px;" class="text-muted">No new notifications right now.</div>';
        if (list) list.innerHTML = msg;
        if (userList) userList.innerHTML = msg;
    };
    
    // Check if user has real notifications
    const hasRealNotifications = currentUser && currentUser.profile && currentUser.profile.notifications && currentUser.profile.notifications.length > 0;

    if (hasRealNotifications) {
        let unreadCount = 0;
        currentUser.profile.notifications.slice(0, 10).forEach((n, idx) => {
            if (!n.read) unreadCount++;
            
            const html = `
                <div>${n.message}</div>
                <div style="font-size:10px; color:var(--text-muted); margin-top:4px;">${new Date(n.timestamp).toLocaleString()}</div>
            `;
            appendNotif(html, n.read);

            // Mark as read immediately when viewed
            if (!n.read) {
                currentUser.profile.notifications[idx].read = true;
            }
        });

        if (unreadCount > 0) {
            localStorage.setItem('aura_users', JSON.stringify(aura_users));
            if (typeof db !== 'undefined') {
                db.collection('users').doc(currentUser.username).set({ notifications: currentUser.profile.notifications }, { merge: true });
            }
        }
    } else {
        // Fallback to dummy notifications for admin/worker if no real notifications exist
        if (userRole === 'admin' || userRole === 'worker') {
            let relevantComplaints = [];
            if (userRole === 'admin') {
                relevantComplaints = complaints.slice(0, 5);
            } else if (userRole === 'worker') {
                relevantComplaints = complaints.filter(c => c.workerAssigned === currentUser.username).slice(0, 5);
            }

            if (relevantComplaints.length === 0) {
                appendEmpty();
                return;
            }

            relevantComplaints.forEach(c => {
                let msg = '';
                if (userRole === 'admin') {
                    msg = `New update on <b>${c.id}</b>: ${c.status}`;
                } else {
                    msg = `You are assigned to <b>${c.id}</b> (${c.status})`;
                }

                const html = `
                    <div style="font-weight:bold; color:var(--primary); margin-bottom:2px;">${c.id}</div>
                    <div>${msg}</div>
                    <div style="font-size:10px; color:var(--text-muted); margin-top:4px;">${new Date(c.timestamp).toLocaleString()}</div>
                `;
                appendNotif(html, false);
            });
        } else {
            appendEmpty();
        }
    }
}

// Auth
function handleLogin(e) {
    e.preventDefault();
    if (!validateForm('login-form')) {
        showToast(i18n[currentLang].err_login || 'Please fix the errors before logging in', 'error');
        return;
    }
    const username = document.getElementById('login-username').value;
    const pass = document.getElementById('login-password').value;
    const remember = document.getElementById('login-remember').checked;

    let dept = '';
    
    if (username === 'Athish' && pass === '1234') {
        showToast('Please use the Admin Portals to login as Admin.', 'warning');
        return;
    }
    const userProfile = aura_users[username];
    if (userProfile && userProfile.isBanned) {
        showToast('Your account is suspended due to low performance or policy violations.', 'error');
        return;
    }
    if (!userProfile || userProfile.password !== pass) {
        showToast('Invalid username or password!', 'error');
        return;
    }
    if (userProfile.role && userProfile.role !== userRole) {
        showToast('Invalid username or password!', 'error');
        return;
    }
    if (userRole === 'worker' || userRole === 'admin') {
        dept = userProfile.department || '';
    }

    if (remember) localStorage.setItem('aura_remember', username);
    else localStorage.removeItem('aura_remember');

    currentUser = { username, role: userRole, profile: userProfile || null, department: dept };
    finalizeLogin(username, remember, dept);
}

function handleDeptLogin(e) {
    e.preventDefault();
    if (!validateForm('dept-login-form')) {
        showToast(i18n[currentLang].err_login || 'Please fix the errors before logging in', 'error');
        return;
    }
    const username = document.getElementById('dept-login-username').value;
    const pass = document.getElementById('dept-login-password').value;
    const selectedDept = document.getElementById('dept-login-department').value;
    // We don't have a remember me on the dept login form currently, just default to false
    const remember = false; 
    
    let dept = '';

    if (username === 'Athish' && pass === '1234') {
        dept = selectedDept;
    } else {
        const userProfile = aura_users[username];
        if (!userProfile || userProfile.password !== pass || userProfile.role !== 'admin') {
            showToast('Invalid Admin Credentials!', 'error');
            return;
        }
        if (userProfile.department !== selectedDept && selectedDept !== 'All') {
            showToast('You do not have access to this department', 'error');
            return;
        }
        dept = userProfile.department;
    }

    userRole = 'admin';
    currentUser = { username, role: 'admin', profile: aura_users[username] || null, department: dept };
    
    // Hide all admin selection UI
    document.getElementById('sec-admin-dept-login').classList.add('hidden');
    document.getElementById('sec-admin-portals').classList.add('hidden');
    
    finalizeLogin(username, remember, dept);
}

function finalizeLogin(username, remember, dept) {

    if (remember) localStorage.setItem('aura_remember', username);
    else localStorage.removeItem('aura_remember');

    document.getElementById('user-greeting').textContent = `Hello, ${username}`;

    pages.login.classList.add('hidden');
    document.getElementById('user-greeting').classList.remove('hidden');
    document.getElementById('btn-notifications').classList.remove('hidden');
    document.getElementById('btn-logout').classList.remove('hidden');

    if (userRole === 'admin') {
        pages.admin.classList.remove('hidden');
        const langToggle = document.getElementById('btn-lang-toggle');
        if (langToggle) langToggle.style.display = '';
        
        const adminTitle = document.getElementById('admin-dashboard-title');
        const filterDept = document.getElementById('filter-dept');
        
        if (currentUser.department && currentUser.department !== 'All') {
            if (adminTitle) adminTitle.textContent = `${currentUser.department} Admin Dashboard`;
            if (filterDept) {
                filterDept.value = currentUser.department;
                filterDept.disabled = true;
            }
        } else {
            if (adminTitle) adminTitle.textContent = 'Global Admin Dashboard';
            if (filterDept) {
                filterDept.value = 'All';
                filterDept.disabled = false;
            }
        }
        
        currentLang = 'en';
        applyTranslations();
        refreshActiveViews();
    } else if (userRole === 'worker') {
        document.getElementById('sec-worker').classList.remove('hidden');
        const langToggle = document.getElementById('btn-lang-toggle');
        if (langToggle) langToggle.style.display = '';
        
        refreshActiveViews();
        document.querySelector('[data-target="worker-profile"]').click();
    } else {
        pages.user.classList.remove('hidden');
        const langToggle = document.getElementById('btn-lang-toggle');
        if (langToggle) langToggle.style.display = '';
        refreshActiveViews();
        // Fix Leaflet map in hidden div
        setTimeout(() => { if(typeof submitMap !== 'undefined' && submitMap) submitMap.invalidateSize(); }, 300);
        document.querySelector('[data-target="user-profile"]').click();
    }
    populateProfileForms();
    showToast(`Logged in as ${userRole.toUpperCase()}`, 'success');
}

function handleSignup(e) {
    e.preventDefault();
    if (!validateForm('signup-form')) {
        showToast('Please fix the errors in the sign up form', 'error');
        return;
    }
    
    // In a real app we would use Firebase Auth. For now, creating a profile mapped to the email/phone.
    const name = document.getElementById('signup-name').value;
    const username = document.getElementById('signup-username').value;
    const email = document.getElementById('signup-email').value;
    const phone = document.getElementById('signup-phone').value;
    const state = document.getElementById('signup-state').value;
    const pincode = document.getElementById('signup-pincode').value;
    const address = document.getElementById('signup-address').value;
    const pass = document.getElementById('signup-password').value;
    
    const genderEl = document.querySelector('input[name="signup-gender"]:checked');
    if (!genderEl) {
        showToast('Please select your gender', 'error');
        return;
    }
    const gender = genderEl.value;

    if (pincode.length !== 6 || isNaN(pincode)) {
        showToast('Pincode must be exactly 6 digits', 'error');
        return;
    }
    if (pass.length < 6) {
        showToast('Password must be at least 6 characters', 'error');
        return;
    }

    if (aura_users[username]) {
        showToast('Account with this username already exists! Please Login.', 'warning');
        return;
    }

    const newProfile = {
        name, phone, email, address, state, pincode, gender, role: userRole, password: pass
    };

    aura_users[username] = newProfile;
    localStorage.setItem('aura_users', JSON.stringify(aura_users));
    
    if (typeof db !== 'undefined') {
        db.collection('users').doc(username).set(newProfile, { merge: true })
            .catch(err => console.error("Firebase error saving new user:", err));
    }

    // Auto Login
    document.getElementById('login-username').value = username;
    document.getElementById('login-password').value = pass;
    document.getElementById('login-form').dispatchEvent(new Event('submit'));
}

function logout() {
    currentUser = null;
    document.getElementById('user-greeting').classList.add('hidden');
    document.getElementById('btn-notifications').classList.add('hidden');
    document.getElementById('btn-logout').classList.add('hidden');
    pages.user.classList.add('hidden');
    pages.admin.classList.add('hidden');
    const secWorker = document.getElementById('sec-worker');
    if (secWorker) secWorker.classList.add('hidden');
    pages.login.classList.remove('hidden');
    const langToggle = document.getElementById('btn-lang-toggle');
    if (langToggle) langToggle.style.display = '';
    document.getElementById('login-form').reset();
    
    // Hide chatbot components on logout
    const chatbotFab = document.getElementById('chatbot-fab');
    if (chatbotFab) chatbotFab.classList.add('hidden');
    const chatbotModal = document.getElementById('chatbot-modal');
    if (chatbotModal) chatbotModal.classList.add('hidden');
}

function saveComplaints() {
    try {
        localStorage.setItem('aura_complaints', JSON.stringify(complaints));
    } catch (e) {
        console.warn('Failed to save to localStorage:', e);
    }
    // Firebase fallback sync via batch to prevent onSnapshot storm
    if (typeof db !== 'undefined') {
        const validDocs = complaints.filter(c => c.id && !c.id.startsWith('MOCK'));
        for (let i = 0; i < validDocs.length; i += 450) {
            const chunk = validDocs.slice(i, i + 450);
            const batch = db.batch();
            chunk.forEach(c => {
                batch.set(db.collection('complaints').doc(c.id), c, { merge: true });
            });
            batch.commit().catch(e => console.error(e));
        }
    }
}

// AI Mock Function
async function analyzeComplaintAI(text) {
    const tLower = text.toLowerCase();
    
    // Department Detection
    const keywords = {
        'Public Department': ['road', 'street', 'pothole', 'bridge', 'crack', 'asphalt', 'சாலை', 'தெரு', 'பாலம்', 'குழி'],
        'Water Department': ['water', 'pipe', 'leak', 'drainage', 'sewage', 'drinking', 'தண்ணீர்', 'குடிநீர்', 'குழாய்', 'கழிவுநீர்'],
        'Electricity Department': ['electric', 'light', 'wire', 'power', 'eb', 'transformer', 'current', 'மின்சாரம்', 'மின்விளக்கு', 'மின்கம்பம்'],
        'Municipal Department': ['garbage', 'trash', 'waste', 'clean', 'sanitation', 'dustbin', 'குப்பை', 'கழிவு', 'சுத்தம்'],
        'Police Department': ['police', 'theft', 'crime', 'security', 'robbery', 'fight', 'காவல்', 'திருட்டு', 'சண்டை', 'பாதுகாப்பு']
    };

    let department = 'Other';
    for (const [dept, words] of Object.entries(keywords)) {
        if (words.some(w => tLower.includes(w))) {
            department = dept;
            break;
        }
    }

    // Urgency Detection
    let urgency = 'Low';
    const criticalWords = ['fire', 'blood', 'accident', 'dying', 'emergency', 'death', 'theft', 'robbery'];
    const highWords = ['water leak', 'power cut', 'no power', 'broken pipe', 'transformer spark'];
    const mediumWords = ['garbage', 'pothole', 'noise', 'dustbin'];

    if (criticalWords.some(w => tLower.includes(w))) urgency = 'Critical';
    else if (highWords.some(w => tLower.includes(w))) urgency = 'High';
    else if (mediumWords.some(w => tLower.includes(w))) urgency = 'Medium';

    // Mock processing delay for AI
    await new Promise(r => setTimeout(r, 1500));

    return { department, urgency };
}

// AI Mock & Complaint Handling
async function handleComplaintSubmit(e) {
    e.preventDefault();

    if (!validateForm('complaint-form')) {
        showToast(i18n[currentLang].err_complaint || 'Please fill all required fields correctly.', 'error');
        return;
    }

    const validationErrorDiv = document.getElementById('validation-error');
    if (validationErrorDiv) validationErrorDiv.classList.add('hidden');

    // 1. Profile Check
    if (!currentUser || !currentUser.profile || !currentUser.profile.name || !currentUser.profile.phone || !currentUser.profile.email || !currentUser.profile.address) {
        if (validationErrorDiv) {
            validationErrorDiv.textContent = i18n[currentLang].msg_profile_req || "Please complete your profile before submitting.";
            validationErrorDiv.classList.remove('hidden');
        }
        showToast(i18n[currentLang].msg_profile_req || "Please complete your profile before submitting.", 'warning');
        
        // Redirect to profile
        const profileBtn = document.querySelector('[data-target="user-profile"]');
        if (profileBtn) profileBtn.click();

        // Highlight missing fields
        const profileInputs = ['profile-name', 'profile-phone', 'profile-email', 'profile-address'];
        profileInputs.forEach(id => {
            const el = document.getElementById(id);
            if (el && (!el.value || el.value.trim() === '')) {
                el.parentElement.classList.add('error-highlight');
                setTimeout(() => el.parentElement.classList.remove('error-highlight'), 3000);
            }
        });
        
        return;
    }

    const text = document.getElementById('complaint-text').value;
    let department = document.getElementById('complaint-department').value;
    const location = document.getElementById('complaint-location').value;
    let priority = document.getElementById('complaint-priority').value;

    if (department === 'Other') {
        const customDept = document.getElementById('custom-department').value;
        if (!customDept.trim()) {
            if (validationErrorDiv) {
                validationErrorDiv.textContent = "Please enter a custom department name.";
                validationErrorDiv.classList.remove('hidden');
            }
            return;
        }
        department = customDept.trim();
    }

    if (!text.trim() || !location.trim()) return;

    // 2. Initial Validation
    if (text.trim().length < 10) {
        showToast(i18n[currentLang].msg_invalid_complaint, 'error');
        return;
    }

    // 3. Media Requirement Check
    const imageFile = document.getElementById('complaint-image').files[0];
    const videoFile = document.getElementById('complaint-video').files[0];
    if (!imageFile && !videoFile) {
        showToast(i18n[currentLang].msg_media_req, 'warning');
        return;
    }

    // Show Loader with AI text
    const loader = document.getElementById('loader');
    const loaderSubtext = document.getElementById('loader-subtext');
    const originalSubtext = loaderSubtext.textContent;
    loaderSubtext.textContent = 'AI is analyzing your complaint...';
    loader.classList.remove('hidden');

    // 4. AI Analysis
    try {
        const aiResult = await analyzeComplaintAI(text);
        
        // Only overwrite if department is 'Other' or not set
        if (aiResult.department !== 'Other' && (department === 'Other' || !department)) {
            department = aiResult.department;
            document.getElementById('complaint-department').value = department;
        } else if (!department || department === '') {
            loader.classList.add('hidden');
            loaderSubtext.textContent = originalSubtext;
            showToast(i18n[currentLang].msg_invalid_complaint, 'error');
            return;
        }

        let urgency = priority;

        let userPhoto = null;
        if (imageFile) {
            try {
                userPhoto = await compressImage(imageFile);
            } catch (e) { console.error('Image read error', e); }
        }

        const complaintId = 'CMP-2026-' + Math.floor(1000 + Math.random() * 9000);
        const lat = document.getElementById('complaint-lat').value;
        const lng = document.getElementById('complaint-lng').value;

        const newComplaint = {
            id: complaintId,
            user: currentUser.username,
            profile: currentUser.profile,
            text: text,
            department: department,
            location: location,
            lat: lat,
            lng: lng,
            userPhoto: userPhoto,
            adminPhoto: null,
            workerAssigned: '',
            urgency: urgency,
            status: 'Pending',
            timestamp: new Date().toISOString(),
            upvotes: 0
        };

        complaints.unshift(newComplaint);
        saveComplaints();
        
        addActivityLog('creation', `New grievance registered: ${complaintId}`, complaintId);

        loader.classList.add('hidden');
        loaderSubtext.textContent = originalSubtext;
        document.getElementById('complaint-form').reset();
        document.getElementById('upload-status-img').textContent = i18n[currentLang].lbl_no_image || 'No image';
        document.getElementById('upload-status-vid').textContent = i18n[currentLang].lbl_no_video || 'No video';

        const successMsg = currentLang === 'ta' ? `உங்கள் குறை பதிவு செய்யப்பட்டது. ID: ${complaintId}` : (currentLang === 'hi' ? `आपकी शिकायत दर्ज कर ली गई है। ID: ${complaintId}` : (currentLang === 'ml' ? `നിങ്ങളുടെ പരാതി രജിസ്റ്റർ ചെയ്തു. ID: ${complaintId}` : (currentLang === 'kn' ? `ನಿಮ್ಮ ದೂರು ನೋಂದಾಯಿಸಲಾಗಿದೆ. ID: ${complaintId}` : `Your complaint has been registered. ID: ${complaintId}`)));
        showToast(successMsg, 'success');
        createNotification(currentUser.username, successMsg);
        setTimeout(() => {
            showToast(`Complaint categorized as: ${department} | Urgency: ${urgency}`, 'info');
        }, 500);

        // Simulate Notification
        setTimeout(() => {
            document.getElementById('notif-dot').classList.remove('hidden');
        }, 2000);

        refreshActiveViews();
        
        setTimeout(() => {
            if (confirm(`Your complaint ${complaintId} has been registered successfully. Do you want to download the acknowledgement receipt?`)) {
                generateReceiptPDF(complaintId);
            }
        }, 1000);
    } catch (err) {
        console.error("Error submitting complaint:", err);
        loader.classList.add('hidden');
        loaderSubtext.textContent = originalSubtext;
        showToast("An error occurred during submission. Please try again.", "error");
    }
}

// Rendering
function renderUserQueries() {
    const list = document.getElementById('user-queries-list');
    if (!list) return;
    
    if (!currentUser || !currentUser.username) {
        list.innerHTML = '<tr><td colspan="4" class="text-muted" style="text-align:center;">' + window.t('query_not_logged_in') + '</td></tr>';
        return;
    }
    
    const userQueries = contacts.filter(c => c.user === currentUser.username);
    if (userQueries.length === 0) {
        list.innerHTML = '<tr><td colspan="4" class="text-muted" style="text-align:center;">' + window.t('query_no_queries') + '</td></tr>';
        return;
    }
    
    list.innerHTML = userQueries.map(c => {
        let latestMsg = '-';
        if (c.messages && c.messages.length > 0) {
            latestMsg = c.messages[c.messages.length - 1].text;
        } else if (c.adminReply) {
            latestMsg = c.adminReply;
        }
        
        return `
        <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
            <td style="padding: 8px;">${new Date(c.timestamp).toLocaleDateString()}</td>
            <td style="padding: 8px;">${c.subject}</td>
            <td style="padding: 8px;"><span class="badge ${c.status === 'Resolved' ? 'badge-success' : (c.status === 'Escalated' ? 'badge-danger' : 'badge-warning')}">${c.status || (c.resolved ? 'Resolved' : 'Pending')}</span></td>
            <td style="padding: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="max-width: 200px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${latestMsg}">${latestMsg}</span>
                    <button class="btn-primary" style="padding: 4px 10px; font-size: 0.8rem;" onclick="openQueryChatModal('${c.id}')"><span class="material-icons-outlined" style="font-size:16px;">chat</span> Chat</button>
                </div>
            </td>
        </tr>
    `}).join('');
}

function renderUserComplaints(searchId = null) {
    const container = document.getElementById('user-complaints-list');
    container.innerHTML = '';

    let userComplaints = complaints.filter(c => c.user === currentUser.username);
    if (searchId) {
        userComplaints = complaints.filter(c => c.id && c.id.toLowerCase().includes(searchId.toLowerCase()));
        if (userComplaints.length === 0) {
            container.innerHTML = `<p class="text-muted">${i18n[currentLang].msg_no_id_match || 'No complaint found with that ID.'}</p>`;
            return;
        }
    } else {
        if (userComplaints.length === 0) {
            container.innerHTML = `<p class="text-muted">${i18n[currentLang].msg_no_complaints || 'You have no complaints.'}</p>`;
            return;
        }
    }

    userComplaints.forEach(c => {
        container.innerHTML += createCardHTML(c, false, true);
    });
}



function renderAdminComplaints() {
    const container = document.getElementById('admin-complaints-grid');
    container.innerHTML = '';

    const titleEl = document.getElementById('admin-dashboard-title');
    if (titleEl) titleEl.textContent = 'Overview';

    let deptFilter = 'All';
    const filterDeptEl = document.getElementById('filter-dept');
    if (filterDeptEl) {
        deptFilter = filterDeptEl.value;
    }
    
    // Siloed department check
    if (currentUser && currentUser.role === 'admin' && currentUser.department && currentUser.department !== 'All') {
        deptFilter = currentUser.department;
        if (titleEl) titleEl.textContent = `${deptFilter} Overview`;
    }

    const statusFilter = adminDashboardFilter;

    let filtered = complaints.filter(c => {
        const matchDept = deptFilter === 'All' || c.department === deptFilter;
        
        let matchStatus = true;
        if (statusFilter === 'Pending') matchStatus = c.status === 'Pending';
        else if (statusFilter === 'In Progress') matchStatus = c.status === 'In Progress';
        else if (statusFilter === 'Resolved') matchStatus = c.status === 'Resolved';
        else if (statusFilter === 'Delayed') {
            const submittedDate = new Date(c.timestamp);
            matchStatus = c.status !== 'Resolved' && c.status !== 'Rejected' && (new Date() - submittedDate) > 3 * 24 * 60 * 60 * 1000;
        }
        else if (statusFilter === 'Critical') matchStatus = c.urgency === 'Critical' || c.urgency === 'High';
        
        return matchDept && matchStatus;
    });

    // Auto-Priority Sort: Critical / Emergency at the top
    filtered.sort((a, b) => {
        const priorityA = a.urgency === 'Critical' ? 3 : (a.urgency === 'High' ? 2 : (a.urgency === 'Medium' ? 1 : 0));
        const priorityB = b.urgency === 'Critical' ? 3 : (b.urgency === 'High' ? 2 : (b.urgency === 'Medium' ? 1 : 0));
        return priorityB - priorityA;
    });

    if (filtered.length === 0) {
        container.innerHTML = `<p class="text-muted" style="text-align:center; padding: 40px;">No complaints found in ${deptFilter}.</p>`;
        return;
    }

    filtered.forEach(c => {
        const div = document.createElement('div');
        div.innerHTML = createCardHTML(c, true);
        div.firstElementChild.addEventListener('click', () => openAdminModal(c.id));
        container.appendChild(div.firstElementChild);
    });
}

function renderAdminArchive() {
    const container = document.getElementById('admin-archive-grid');
    if (!container) return;
    container.innerHTML = '';

    const archived = complaints.filter(c => {
        const isMyDept = !currentUser || currentUser.role !== 'admin' || !currentUser.department || currentUser.department === 'All' || c.department === currentUser.department;
        if (!isMyDept) return false;
        return c.status === 'Resolved' || c.status === 'Rejected';
    });

    if (archived.length === 0) {
        container.innerHTML = `<p class="text-muted">${i18n[currentLang].msg_no_archived || 'No archived complaints found.'}</p>`;
        return;
    }

    archived.forEach(c => {
        const div = document.createElement('div');
        div.innerHTML = createCardHTML(c, true);
        div.firstElementChild.addEventListener('click', () => openAdminModal(c.id));
        container.appendChild(div.firstElementChild);
    });
}

function renderAdminFeedback() {
    const grid = document.getElementById('admin-feedback-grid');
    if (!grid) return;
    
    const filterSelect = document.getElementById('admin-feedback-filter');
    const searchInput = document.getElementById('admin-feedback-search');
    const filter = filterSelect ? filterSelect.value : 'All';
    const search = searchInput ? searchInput.value.toLowerCase() : '';

    let items = [];

    // Add Ratings
    if (filter === 'All' || filter === 'Ratings') {
        let ratedComplaints = complaints.filter(c => c.rating);
        if (currentUser && currentUser.role === 'admin' && currentUser.department && currentUser.department !== 'All') {
            ratedComplaints = ratedComplaints.filter(c => c.department === currentUser.department);
        }
        ratedComplaints.forEach(c => {
            items.push({
                type: 'Rating',
                id: c.id,
                name: c.name || 'Anonymous User',
                subject: `Worker Rating: ${c.workerAssigned || 'Unknown'}`,
                workerAssigned: c.workerAssigned,
                rating: c.rating,
                message: c.review || 'No written review.',
                timestamp: c.timestamp,
                dateObj: new Date(c.timestamp)
            });
        });
    }

    // Filter by search
    if (search) {
        items = items.filter(item => 
            (item.name && item.name.toLowerCase().includes(search)) ||
            (item.subject && item.subject.toLowerCase().includes(search)) ||
            (item.message && item.message.toLowerCase().includes(search))
        );
    }

    // Sort by newest
    items.sort((a, b) => b.dateObj - a.dateObj);

    if (items.length === 0) {
        grid.innerHTML = `<div class="glass-panel" style="padding: 20px; grid-column: 1 / -1; text-align: center;"><p class="text-muted">No feedback or queries found.</p></div>`;
        return;
    }

    grid.innerHTML = items.map(item => `
        <div class="glass-panel card-hover" style="padding: 20px; display: flex; flex-direction: column;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 12px;">
                <span class="badge" style="background: ${item.type === 'Rating' ? 'rgba(251, 191, 36, 0.2)' : 'rgba(6, 182, 212, 0.2)'}; color: ${item.type === 'Rating' ? '#fbbf24' : '#06b6d4'};">
                    ${item.type === 'Rating' ? '<span class="material-icons-outlined" style="font-size:14px; vertical-align:middle;">star</span> Rating' : '<span class="material-icons-outlined" style="font-size:14px; vertical-align:middle;">mail</span> Query'}
                </span>
                <span class="text-muted" style="font-size: 0.8rem;">${new Date(item.timestamp).toLocaleDateString()}</span>
            </div>
            <h4 style="margin: 0 0 8px 0; color: var(--text-main);">${item.subject}</h4>
            <div style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 12px; flex: 1;">
                <p style="margin: 0 0 8px 0;"><strong>From:</strong> ${item.name} ${item.emailPhone ? `(${item.emailPhone})` : ''}</p>
                <p style="margin: 0; line-height: 1.5; white-space: pre-wrap;">"${item.message}"</p>
            </div>
            ${item.type === 'Rating' ? `
                <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-top: auto;">
                    <div style="display:flex; gap: 4px; color: #fbbf24;">
                        ${Array.from({length: 5}).map((_, i) => `<span class="material-icons-outlined" style="font-size: 16px;">${i < item.rating ? 'star' : 'star_border'}</span>`).join('')}
                    </div>
                    <div style="display:flex; gap: 8px;">
                        <button class="btn-secondary" style="padding:4px 8px; font-size:0.75rem;" onclick="openAdminModal('${item.id}')">View Complaint</button>
                    </div>
                </div>
            ` : ''}
        </div>
    `).join('');
}

// Ensure the filter and search triggers the render
document.addEventListener('input', (e) => {
    if (e.target.id === 'admin-feedback-search') {
        if (typeof renderAdminFeedback === 'function') renderAdminFeedback();
    }
    if (e.target.id === 'admin-queries-search') {
        if (typeof renderAdminQueries === 'function') renderAdminQueries();
    }
});
document.addEventListener('change', (e) => {
    if (e.target.id === 'admin-feedback-filter') {
        if (typeof renderAdminFeedback === 'function') renderAdminFeedback();
    }
    if (e.target.id === 'admin-queries-filter') {
        if (typeof renderAdminQueries === 'function') renderAdminQueries();
    }
    if (e.target.id === 'admin-map-filter-dept' || e.target.id === 'admin-map-filter-status') {
        if (typeof renderAdminMapDashboard === 'function') renderAdminMapDashboard();
    }
});

function renderAdminQueries() {
    const grid = document.getElementById('admin-queries-grid');
    if (!grid) return;
    
    const filterSelect = document.getElementById('admin-queries-filter');
    const searchInput = document.getElementById('admin-queries-search');
    const filter = filterSelect ? filterSelect.value : 'All';
    const search = searchInput ? searchInput.value.toLowerCase() : '';

    let items = [...contacts];

    if (filter === 'Unanswered') {
        items = items.filter(c => !c.resolved);
    } else if (filter === 'Resolved') {
        items = items.filter(c => c.resolved);
    }

    if (search) {
        items = items.filter(item => 
            (item.name && item.name.toLowerCase().includes(search)) ||
            (item.subject && item.subject.toLowerCase().includes(search)) ||
            (item.message && item.message.toLowerCase().includes(search))
        );
    }

    items.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    if (items.length === 0) {
        grid.innerHTML = `<div class="glass-panel" style="padding: 20px; grid-column: 1 / -1; text-align: center;"><p class="text-muted">No queries found.</p></div>`;
        return;
    }

    grid.innerHTML = items.map(item => {
        const dateObj = new Date(item.timestamp);
        const hoursPassed = (new Date() - dateObj) / (1000 * 60 * 60);
        let slaWarning = '';
        let slaClass = '';
        
        if (!item.resolved) {
            if (hoursPassed > 48) {
                slaWarning = `<span class="badge rejected" style="margin-top: 8px; display: inline-block;">SLA Breached (>48h)</span>`;
                slaClass = 'pulse-danger';
            } else if (hoursPassed > 24) {
                slaWarning = `<span class="badge warning" style="margin-top: 8px; display: inline-block; background: var(--warning); color: #000;">SLA Warning (>24h)</span>`;
                slaClass = 'border-warning';
            }
        }

        return `
        <div class="glass-panel card-hover ${slaClass}" style="padding: 20px; display: flex; flex-direction: column;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 12px;">
                <span class="badge" style="background: rgba(6, 182, 212, 0.2); color: #06b6d4;">
                    <span class="material-icons-outlined" style="font-size:14px; vertical-align:middle;">mail</span> Contact Query
                </span>
                <span class="text-muted" style="font-size: 0.8rem;">${dateObj.toLocaleDateString()}</span>
            </div>
            <h4 style="margin: 0 0 8px 0; color: var(--text-main);">${item.subject}</h4>
            <div style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 12px; flex: 1;">
                <p style="margin: 0 0 8px 0;"><strong>From:</strong> ${item.name} ${item.emailPhone ? `(${item.emailPhone})` : ''}</p>
                <p style="margin: 0; line-height: 1.5; white-space: pre-wrap;">"${item.message}"</p>
                ${slaWarning}
            </div>
            <div style="margin-top: auto; display: flex; gap: 8px;">
                ${!item.resolved ? `<button class="btn-primary mark-query-resolved-btn" data-id="${item.id}" style="padding:4px 8px; font-size:0.75rem;">Mark Resolved</button>` : `<span class="badge resolved">Resolved</span>`}
                <button class="btn-primary chat-query-btn" data-id="${item.id}" style="padding:4px 8px; font-size:0.75rem; background: var(--accent);">Chat</button>
                <button class="btn-secondary delete-query-btn" data-id="${item.id}" style="padding:4px 8px; font-size:0.75rem;">Delete</button>
            </div>
        </div>
        `;
    }).join('');
}

let adminMapInstance = null;
let adminMapMarkers = [];
function renderAdminMapDashboard() {
    const container = document.getElementById('admin-map-container');
    if (!container) return;

    if (!adminMapInstance) {
        adminMapInstance = L.map('admin-map-container').setView([20.5937, 78.9629], 5);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            className: 'map-tiles'
        }).addTo(adminMapInstance);
        
        // Fix for Leaflet rendering issues when container is initially hidden
        setTimeout(() => adminMapInstance.invalidateSize(), 500);
    } else {
        adminMapInstance.invalidateSize();
    }

    // Clear existing markers
    adminMapMarkers.forEach(m => adminMapInstance.removeLayer(m));
    adminMapMarkers = [];

    const deptFilter = document.getElementById('admin-map-filter-dept') ? document.getElementById('admin-map-filter-dept').value : 'All';
    const statusFilter = document.getElementById('admin-map-filter-status') ? document.getElementById('admin-map-filter-status').value : 'All';

    let mapComplaints = complaints.filter(c => c.lat && c.lng);

    if (currentUser && currentUser.role === 'admin' && currentUser.department && currentUser.department !== 'All') {
        mapComplaints = mapComplaints.filter(c => c.department === currentUser.department);
    }

    if (statusFilter !== 'All') {
        mapComplaints = mapComplaints.filter(c => c.status === statusFilter);
    }

    mapComplaints.forEach(c => {
        let color = '#3b82f6'; // default blue
        if (c.status === 'Resolved') color = '#10b981';
        else if (c.urgency === 'Critical' || c.urgency === 'High') color = '#ef4444';
        
        const circle = L.circleMarker([c.lat, c.lng], {
            radius: 8,
            fillColor: color,
            color: '#fff',
            weight: 2,
            opacity: 1,
            fillOpacity: 0.8
        }).addTo(adminMapInstance);

        const dateStr = c.timestamp ? new Date(c.timestamp).toLocaleDateString() : 'N/A';
        circle.bindPopup(`
            <div style="color: #333; font-family: 'Inter', sans-serif;">
                <h4 style="margin: 0 0 4px 0; font-size: 14px;">${c.id}</h4>
                <p style="margin: 0 0 4px 0; font-size: 12px;"><strong>Category:</strong> ${c.department || 'General'}</p>
                <p style="margin: 0 0 4px 0; font-size: 12px;"><strong>Status:</strong> ${c.status}</p>
                <p style="margin: 0 0 4px 0; font-size: 12px;"><strong>Location:</strong> ${c.location || c.lat + ',' + c.lng}</p>
                <p style="margin: 0 0 4px 0; font-size: 12px;"><strong>Date:</strong> ${dateStr}</p>
                <p style="margin: 0 0 4px 0; font-size: 12px;"><strong>Priority:</strong> ${c.urgency}</p>
                ${c.workerAssigned ? `<p style="margin: 0 0 4px 0; font-size: 12px;"><strong>Worker:</strong> ${c.workerAssigned}</p>` : ''}
                <button onclick="openAdminModal('${c.id}')" style="margin-top: 8px; padding: 4px 8px; background: #2563eb; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 11px;">View Details</button>
            </div>
        `);
        adminMapMarkers.push(circle);
    });
}

function createCardHTML(c, isAdmin, showTimeline = false, isPublic = false) {
    const date = c.timestamp ? new Date(c.timestamp).toLocaleDateString() : 'N/A';
    const elapsed = window.AuraUtils ? window.AuraUtils.getElapsedTime(c.timestamp) : date;
    const t = i18n[currentLang];

    // Status colors
    let statusClass = 'pending';
    let statusText = t.status_pending || c.status || 'Pending';
    if (c.status === 'Assigned') { statusClass = 'assigned'; statusText = t.status_assigned || c.status; }
    if (c.status === 'In Progress') { statusClass = 'progress'; statusText = t.status_progress || c.status; }
    if (c.status === 'Pending Approval') { statusClass = 'pending'; statusText = 'Pending Approval'; }
    if (c.status === 'Resolved') { statusClass = 'resolved'; statusText = t.status_resolved || c.status; }
    if (c.status === 'Rejected') { statusClass = 'rejected'; statusText = t.status_rejected || c.status; }

    const urgencyText = c.urgency === 'Critical' ? 'Critical' : (c.urgency === 'High' ? (t.priority_high || c.urgency) : (t.priority_medium || c.urgency || 'Normal'));

    let timelineHTML = '';
    if (showTimeline) {
        timelineHTML = `
        <div class="timeline">
            <div class="timeline-item completed">
                <div class="timeline-dot"><span class="material-icons-outlined">check</span></div>
                <div class="timeline-content"><h4>${t.timeline_submitted || 'Submitted'}</h4><p>${date}</p></div>
            </div>
            <div class="timeline-item ${['Assigned', 'In Progress', 'Pending Approval', 'Resolved'].includes(c.status) ? 'completed' : (c.status === 'Pending' ? 'active' : '')}">
                <div class="timeline-dot"><span class="material-icons-outlined">assignment</span></div>
                <div class="timeline-content"><h4>${t.timeline_assigned || 'Assigned to'} ${c.department}</h4><p>${t.timeline_pending_action || 'Pending action'}</p></div>
            </div>
            <div class="timeline-item ${['In Progress', 'Pending Approval', 'Resolved'].includes(c.status) ? 'completed' : (c.status === 'Assigned' ? 'active' : '')}">
                <div class="timeline-dot"><span class="material-icons-outlined">engineering</span></div>
                <div class="timeline-content"><h4>${t.timeline_in_progress || 'In Progress'}</h4><p>${t.timeline_working || 'Working on resolution'}</p></div>
            </div>
            <div class="timeline-item ${c.status === 'Resolved' ? 'completed' : (['In Progress', 'Pending Approval'].includes(c.status) ? 'active' : '')}">
                <div class="timeline-dot"><span class="material-icons-outlined">done_all</span></div>
                <div class="timeline-content"><h4>${t.timeline_resolved || 'Resolved'}</h4><p>${t.timeline_closed || 'Closed'}</p></div>
            </div>
        </div>`;
    }

    let upvoteHTML = '';
    if (isPublic) {
        upvoteHTML = `<button class="upvote-btn"><span class="material-icons-outlined">thumb_up</span> ${c.upvotes || 0}</button>`;
    }
    
    let deleteBtnHTML = '';
    let chatBtnHTML = '';
    if (!isAdmin && !isPublic && userRole === 'user') {
        if (c.status !== 'Resolved' && c.status !== 'Rejected') {
            chatBtnHTML = `<button class="btn-primary" style="padding: 4px 10px; font-size: 0.8rem;" onclick="openUserChatModal('${c.id}')"><span class="material-icons-outlined" style="font-size:16px;">chat</span> Chat</button>`;
        }
    }
    if ((!isAdmin && !isPublic && userRole === 'user') || userRole === 'admin') {
        deleteBtnHTML = `<button class="delete-btn" data-id="${c.id}"><span class="material-icons-outlined" style="font-size:16px;">delete</span> ${t.btn_delete}</button>`;
    }

    // Department Theme
    let themeClass = '';
    if (c.department === 'Water Department') themeClass = 'theme-water';
    else if (c.department === 'Electricity Department') themeClass = 'theme-elec';
    else if (c.department === 'Public Department') themeClass = 'theme-pw';
    else if (c.department === 'Police Department') themeClass = 'theme-police';
    else if (c.department === 'Municipal Department') themeClass = 'theme-muni';

    // Worker Assignment Dropdown (Admin only)
    let assignDropdownHTML = '';
    if (isAdmin && userRole === 'admin') {
        let options = '<option value="">Assign Status...</option>';
        Object.keys(aura_users).forEach(u => {
            const profile = aura_users[u];
            if (profile && profile.role === 'worker') {
                options += `<option value="${u}" ${c.workerAssigned === u ? 'selected' : ''}>${profile.name}</option>`;
            }
        });
        assignDropdownHTML = `
        <div style="margin-top:10px;">
            <select class="glass-select worker-assign-dropdown" data-id="${c.id}" style="padding: 6px; font-size: 0.85rem; width: 100%;">
                ${options}
            </select>
        </div>`;
    }

    // Before/After Photos Layout
    let photosHTML = '';
    const hasAdminPhotos = c.adminPhoto || (c.adminPhotos && c.adminPhotos.length > 0);
    if (c.userPhoto || hasAdminPhotos) {
        let afterPhotosHTML = '';
        if (c.adminPhotos && c.adminPhotos.length > 0) {
            afterPhotosHTML = c.adminPhotos.map(p => `<img src="${p}" style="margin-bottom:4px; max-width: 100%;">`).join('');
        } else if (c.adminPhoto) {
            afterPhotosHTML = `<img src="${c.adminPhoto}">`;
        }

        photosHTML = `
        <div class="repair-photos">
            <div class="repair-photo-box">
                <span class="title">Before Repair</span>
                ${c.userPhoto ? `<img src="${c.userPhoto}">` : '<span class="text-muted" style="font-size:0.8rem; margin-top:8px;">No image provided</span>'}
            </div>
            <div class="repair-photo-box" style="border-color: ${hasAdminPhotos ? 'var(--success)' : 'var(--border)'}; max-height:300px; overflow-y:auto;">
                <span class="title">After Repair</span>
                ${hasAdminPhotos ? `
                    <span class="badge resolved" style="margin-bottom:4px; font-size:0.6rem;">Repair Completed</span>
                    ${afterPhotosHTML}
                ` : `
                    ${userRole === 'worker' ? `
                    <div id="worker-upload-wrapper-${c.id}">
                        <label class="btn-primary" style="margin-top:8px; padding:6px 10px; font-size:0.8rem; cursor:pointer; display:block; text-align:center;">
                            <span class="material-icons-outlined" style="font-size:16px; vertical-align:middle;">upload</span> Select Photo
                            <input type="file" hidden accept="image/*" id="worker-after-file-${c.id}" onchange="document.getElementById('worker-submit-btn-${c.id}').classList.remove('hidden'); document.getElementById('worker-file-name-${c.id}').textContent = this.files[0].name;">
                        </label>
                        <div id="worker-file-name-${c.id}" style="font-size: 0.7rem; color: var(--text-muted); margin-top: 4px; text-align:center;"></div>
                        <button id="worker-submit-btn-${c.id}" class="btn-success hidden worker-after-submit-btn" data-id="${c.id}" style="margin-top: 4px; padding: 6px 10px; font-size: 0.8rem; width: 100%; border:none; border-radius:4px; cursor:pointer; background: var(--success); color: white;">Submit Photo</button>
                    </div>
                    ` : '<span class="text-muted" style="font-size:0.8rem; margin-top:8px;">Pending</span>'}
                `}
            </div>
        </div>`;
    }

    // Citizen Satisfaction Rating
    let ratingHTML = '';
    if (c.status === 'Resolved' && userRole === 'user') {
        const currentRating = c.rating || 0;
        ratingHTML = `
        <div style="margin-top: 12px; padding: 12px; background: rgba(251, 191, 36, 0.1); border: 1px solid rgba(251, 191, 36, 0.3); border-radius: 8px; text-align: center;">
            <div style="font-size:0.85rem; color: #fbbf24; margin-bottom: 4px; font-weight:bold;">Rate Service Quality</div>
            <div class="star-rating" data-id="${c.id}" style="margin-bottom:8px;">
                ${[5,4,3,2,1].map(star => `
                    <input type="radio" id="star${star}_${c.id}" name="rating_${c.id}" value="${star}" ${currentRating == star ? 'checked' : ''}>
                    <label for="star${star}_${c.id}">★</label>
                `).join('')}
            </div>
            <div style="margin-top: 8px; text-align: left;">
                <textarea id="comment-${c.id}" class="glass-input full-width" placeholder="Write a review comment..." style="font-size:0.8rem; padding:6px 10px; height:60px; margin-bottom:6px; resize:none; background: rgba(0,0,0,0.2); border:1px solid var(--border); color:#fff; border-radius:6px; outline:none; display:block; box-sizing:border-box;">${c.reviewComment || ''}</textarea>
                <button class="btn-primary submit-review-btn" data-id="${c.id}" style="padding: 6px 10px; font-size: 0.8rem; border: none; border-radius: 4px; width: 100%; cursor: pointer; background: var(--primary); color:#fff; font-weight:bold;">Submit Review & Rating</button>
            </div>
            ${currentRating > 0 ? `<div style="font-size:0.75rem; color:var(--text-muted); margin-top:8px;">Current Rating: ${currentRating} ★</div>` : ''}
        </div>`;
    }

    // Calculate elapsed time and status timers for citizen user page
    let slaHTML = '';
    if (userRole === 'user' && !isPublic) {
        const submittedDate = new Date(c.timestamp);
        const now = new Date();
        const diffMs = now - submittedDate;
        const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
        const diffDays = Math.floor(diffHours / 24);
        const remainingHours = diffHours % 24;
        
        let elapsedStr = '';
        if (window.AuraUtils) {
            elapsedStr = window.AuraUtils.getElapsedTime(c.timestamp);
        } else if (diffDays > 0) {
            elapsedStr = `${diffDays}d ${remainingHours}h passed since creation`;
        } else {
            elapsedStr = `${diffHours}h passed since creation`;
        }

        const slaDurationHours = 72;
        const hoursRemaining = slaDurationHours - diffHours;
        
        let timerText = '';
        let timerColor = '';
        let showPenaltyBtn = false;

        if (c.status === 'Resolved') {
            timerText = 'Resolved';
            timerColor = 'var(--success)';
        } else if (c.status === 'Rejected') {
            timerText = 'Rejected';
            timerColor = 'var(--text-muted)';
        } else if (hoursRemaining > 24) {
            const remDays = Math.floor(hoursRemaining / 24);
            const remHrs = hoursRemaining % 24;
            timerText = `On Time: ${remDays}d ${remHrs}h remaining`;
            timerColor = 'var(--success)';
        } else if (hoursRemaining >= 0) {
            timerText = `Near Deadline: ${hoursRemaining}h remaining`;
            timerColor = 'var(--warning)';
        } else {
            const exceededHrs = Math.abs(hoursRemaining);
            const exceededDays = Math.floor(exceededHrs / 24);
            const exceededHrsRem = exceededHrs % 24;
            timerText = `Time Exceeded by ${exceededDays}d ${exceededHrsRem}h`;
            timerColor = 'var(--danger)';
            
            if (c.workerAssigned) {
                showPenaltyBtn = true;
            }
        }

        let penaltyActionHTML = '';
        if (showPenaltyBtn) {
            if (!c.penaltyApplied) {
                penaltyActionHTML = `
                    <button class="btn-danger apply-penalty-btn" data-id="${c.id}" style="margin-top: 8px; width: 100%; font-size: 0.8rem; padding: 6px 12px; border: none; border-radius: 6px; cursor: pointer; background: var(--danger); color: white; display: flex; align-items: center; justify-content: center; gap: 4px;">
                        <span class="material-icons-outlined" style="font-size:16px;">report_problem</span> Report Delay (Deduct 2,000 Coins)
                    </button>
                `;
            } else {
                penaltyActionHTML = `
                    <div style="color: var(--danger); font-size: 0.8rem; margin-top: 8px; font-weight: bold; text-align: center; border: 1px solid var(--danger); padding: 6px; border-radius: 6px; background: rgba(239, 68, 68, 0.1);">
                        ⚠️ Penalty of 2,000 coins has been applied.
                    </div>
                `;
            }
        }

        slaHTML = `
        <div style="margin-top: 12px; padding: 12px; background: rgba(255, 255, 255, 0.03); border: 1px solid var(--border); border-radius: 8px;">
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem;">
                <span class="text-muted" style="display:flex; align-items:center; gap:4px;"><span class="material-icons-outlined" style="font-size:14px;">schedule</span> ${elapsedStr}</span>
                <span style="color: ${timerColor}; font-weight: bold; display:flex; align-items:center; gap:4px;">
                    <span class="badge-dot" style="position:static; display:inline-block; width:8px; height:8px; background:${timerColor}; box-shadow:0 0 5px ${timerColor};"></span>
                    ${timerText}
                </span>
            </div>
            ${penaltyActionHTML}
        </div>`;
    }
    
    if (false) {
    let ratingHTML = '';
    if (c.status === 'Resolved' && userRole === 'user') {
        const currentRating = c.rating || 0;
        ratingHTML = `
        <div style="margin-top: 12px; padding: 10px; background: rgba(251, 191, 36, 0.1); border: 1px solid rgba(251, 191, 36, 0.3); border-radius: 8px; text-align: center;">
            <div style="font-size:0.85rem; color: #fbbf24; margin-bottom: 4px;">Rate Service Quality</div>
            <div class="star-rating" data-id="${c.id}">
                ${[5,4,3,2,1].map(star => `
                    <input type="radio" id="star${star}_${c.id}" name="rating_${c.id}" value="${star}" ${currentRating == star ? 'checked' : ''}>
                    <label for="star${star}_${c.id}">★</label>
                `).join('')}
            </div>
            ${currentRating > 0 ? `<div style="font-size:0.75rem; color:var(--text-muted); margin-top:4px;">You rated this ${currentRating} stars</div>` : ''}
        </div>`;
    }

    }

    // PDF Export Button
    let pdfBtnHTML = `<button class="btn-secondary download-pdf-btn" data-id="${c.id}" style="padding: 4px 8px; font-size: 0.75rem; margin-top: 8px;"><span class="material-icons-outlined" style="font-size:14px;">picture_as_pdf</span> Download Report</button>`;

    return `
    <div id="card-${c.id}" class="complaint-card glass-panel ${themeClass} ${(c.urgency === 'High' || c.urgency === 'Critical') ? 'pulse-danger' : ''}">
        <div class="card-header">
            <strong style="display:flex;align-items:center;gap:8px;">
                ${c.id || 'N/A'} 
                <button class="btn-icon copy-id-btn" data-id="${c.id || 'N/A'}" style="padding:4px;width:auto;height:auto;" title="Copy ID">
                    <span class="material-icons-outlined" style="font-size:16px;">content_copy</span>
                </button>
            </strong>
            <span class="badge ${statusClass}">${statusText}</span>
        </div>
        <div class="card-body">
            <p>${c.text || c.issue || 'No description provided.'}</p>
            
            <p style="font-size:0.8rem; color:var(--text-muted); margin-top:8px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center;">
                <span><span class="material-icons-outlined" style="font-size:12px;vertical-align:middle;">location_on</span> ${c.location || (t.lbl_not_provided || 'Not provided')}</span>
                ${c.lat && c.lng ? `<button class="btn-icon view-loc-btn" data-id="${c.id}" data-lat="${c.lat}" data-lng="${c.lng}" title="View Location" style="color:var(--accent);"><span class="material-icons-outlined" style="font-size:18px;">map</span></button>` : ''}
            </p>
            
            ${photosHTML}
            
            ${c.workerAssigned ? `<div style="margin-top:10px; font-size:0.85rem; color:var(--accent);">
                <span class="material-icons-outlined" style="font-size:14px;vertical-align:middle;">engineering</span> <span class="badge assigned">${t.assigned_worker || 'Assigned Worker:'} ${c.workerAssigned}</span>
                ${(() => {
                    if (userRole === 'worker') return ''; // Worker doesn't need to see their own details here
                    let wDetails = null;
                    if (typeof aura_users !== 'undefined' && aura_users[c.workerAssigned]) {
                        wDetails = aura_users[c.workerAssigned];
                    } else if (c.workerDetails) {
                        wDetails = c.workerDetails;
                    }
                    if (wDetails) {
                        const mobile = wDetails.mobile || wDetails.phone || 'N/A';
                        return `<div style="color:var(--text-muted); margin-top:4px; display:flex; align-items:center; gap:8px;">
                            <span>Name: ${wDetails.name || 'N/A'} | Mobile: ${mobile}</span>
                            ${mobile !== 'N/A' ? `
                            <button class="btn-icon copy-mobile-btn" data-mobile="${mobile}" style="padding:4px; width:auto; height:auto;" title="Copy Mobile">
                                <span class="material-icons-outlined" style="font-size:16px;">content_copy</span>
                            </button>
                            ` : ''}
                        </div>`;
                    }
                    return '';
                })()}
            </div>` : ''}
            
            ${assignDropdownHTML}
            ${ratingHTML}
            ${slaHTML}
            ${pdfBtnHTML}
            
            ${c.escalationHistory && c.escalationHistory.length > 0 ? `
                <div style="margin-top: 12px; padding: 10px; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 8px;">
                    <div style="font-size:0.8rem; color: #ef4444; font-weight:bold; margin-bottom: 6px;"><span class="material-icons-outlined" style="font-size:14px; vertical-align:middle;">trending_up</span> Escalation History</div>
                    ${c.escalationHistory.map(e => `
                        <div style="font-size:0.75rem; color:var(--text-muted); display:flex; justify-content:space-between; margin-bottom:2px;">
                            <span>Level ${e.level} ${e.level === 1 ? '(Officer)' : (e.level === 2 ? '(Dept Head)' : '(Super Admin)')}</span>
                            <span>${new Date(e.timestamp).toLocaleDateString()}</span>
                        </div>
                    `).join('')}
                </div>
            ` : ''}

            ${timelineHTML}
        </div>
        <div class="card-meta">
            <span class="badge dept-badge"><span class="material-icons-outlined" style="font-size:12px;vertical-align:middle;">corporate_fare</span> ${c.department || 'General'}</span>
            <span class="badge ${c.urgency === 'High' ? 'rejected' : ''}"><span class="material-icons-outlined" style="font-size:12px;vertical-align:middle;">priority_high</span> ${urgencyText}</span>
            ${upvoteHTML}
            ${chatBtnHTML}
            <button class="btn-secondary read-aloud-btn" data-id="${c.id}" style="padding: 4px 10px; font-size: 0.8rem; margin-right: 8px;"><span class="material-icons-outlined" style="font-size:16px;vertical-align:middle;">volume_up</span> Read Aloud</button>
            ${deleteBtnHTML}
            <span class="text-muted" style="font-size:0.8rem;margin-left:auto;">${elapsed}</span>
        </div>
    </div>
    `;
}

function updateAdminStats() {
    let statComplaints = complaints;
    const isDeptAdmin = currentUser && currentUser.role === 'admin' && currentUser.department && currentUser.department !== 'All';
    
    if (isDeptAdmin) {
        statComplaints = complaints.filter(c => c.department === currentUser.department);
    }
    
    document.getElementById('stat-total').textContent = statComplaints.length;
    const pendingEl = document.getElementById('stat-pending');
    if (pendingEl) pendingEl.textContent = statComplaints.filter(c => c.status === 'Pending').length;
    
    const inProgressEl = document.getElementById('stat-inprogress');
    if (inProgressEl) inProgressEl.textContent = statComplaints.filter(c => c.status === 'In Progress').length;
    
    const resolvedEl = document.getElementById('stat-resolved');
    if (resolvedEl) resolvedEl.textContent = statComplaints.filter(c => c.status === 'Resolved').length;

    document.getElementById('stat-critical').textContent = statComplaints.filter(c => c.urgency === 'High' || c.urgency === 'Critical').length;
    const delayedEl = document.getElementById('stat-delayed');
    if (delayedEl) {
        delayedEl.textContent = statComplaints.filter(c => {
            if (c.status === 'Resolved' || c.status === 'Rejected') return false;
            const submittedDate = new Date(c.timestamp);
            return (new Date() - submittedDate) > 3 * 24 * 60 * 60 * 1000;
        }).length;
    }

    let totalWorkers = 0;
    let totalUsers = 0;
    let totalCompletionSum = 0;
    for (const [username, u] of Object.entries(aura_users)) {
        if (u.role === 'worker') {
            const workerTasks = complaints.filter(c => c.workerAssigned === username);
            const tasksAssigned = workerTasks.length;
            const tasksCompleted = workerTasks.filter(c => c.status === 'Resolved').length;
            if (tasksAssigned > 0) {
                totalCompletionSum += (tasksCompleted / tasksAssigned) * 100;
                totalWorkers++;
            } else {
                totalWorkers++; // still count worker
            }
        } else if (u.role === 'user') {
            totalUsers++;
        }
    }
    const avgWorkerCompletion = totalWorkers > 0 ? Math.round(totalCompletionSum / totalWorkers) : 0;
    const workerCompletionEl = document.getElementById('stat-worker-completion');
    if (workerCompletionEl) workerCompletionEl.textContent = avgWorkerCompletion + '%';
    
    const totalUsersEl = document.getElementById('stat-total-users');
    if (totalUsersEl) totalUsersEl.textContent = totalUsers;
    
    const totalWorkersEl = document.getElementById('stat-total-workers');
    if (totalWorkersEl) totalWorkersEl.textContent = totalWorkers;

    let totalResTime = 0;
    let resCount = 0;
    statComplaints.forEach(c => {
        if (c.status === 'Resolved' && c.timestamp && c.resolvedAt) {
            const start = new Date(c.timestamp);
            const end = new Date(c.resolvedAt);
            const hours = (end - start) / (1000 * 60 * 60);
            if (hours > 0) {
                totalResTime += hours;
                resCount++;
            }
        }
    });
    const avgResTimeEl = document.getElementById('stat-avg-resolution-time');
    if (avgResTimeEl) {
        avgResTimeEl.textContent = resCount > 0 ? (totalResTime / resCount).toFixed(1) + 'h' : 'N/A';
    }

    renderRecentComplaintsTable();
    renderActivityFeed();
}

function renderLeaderboard() {
    const container = document.getElementById('leaderboard-body');
    if (!container) return;
    container.innerHTML = '';

    // Aggregate worker stats
    const workerStats = {};
    
    // Initialize workers from aura_users
    Object.keys(aura_users).forEach(u => {
        if (aura_users[u].role === 'worker') {
            const userObj = aura_users[u];
            workerStats[u] = {
                username: u,
                name: userObj.name || u,
                assigned: 0,
                resolved: 0,
                totalTime: 0,
                countWithTime: 0,
                coins: userObj.coins || 0,
                ratingsSum: 0,
                ratingsCount: 0,
                isBanned: !!userObj.isBanned,
                avatar: userObj.avatar || ''
            };
        }
    });

    // Process complaints for completed works and average ratings
    complaints.forEach(c => {
        if (c.workerAssigned && workerStats[c.workerAssigned]) {
            const w = workerStats[c.workerAssigned];
            w.assigned++;
            
            if (c.status === 'Resolved') {
                w.resolved++;
                
                // Calculate resolution time if timestamps exist
                if (c.timestamp && c.resolvedAt) {
                    const start = new Date(c.timestamp);
                    const end = new Date(c.resolvedAt);
                    const hours = (end - start) / (1000 * 60 * 60);
                    if (hours > 0) {
                        w.totalTime += hours;
                        w.countWithTime++;
                    }
                }

                // Calculate rating
                if (c.rating) {
                    w.ratingsSum += parseFloat(c.rating);
                    w.ratingsCount++;
                }
            }
        }
    });

    // Convert to array and calculate average ratings/speeds
    const leaderboard = Object.values(workerStats).map(w => {
        const avgSpeed = w.countWithTime > 0 ? (w.totalTime / w.countWithTime).toFixed(1) : 'N/A';
        const avgRating = w.ratingsCount > 0 ? parseFloat((w.ratingsSum / w.ratingsCount).toFixed(1)) : 0;
        const completionPct = w.assigned > 0 ? Math.round((w.resolved / w.assigned) * 100) : 0;
        return { ...w, avgSpeed, avgRating, completionPct };
    });

    // Smart Sort: Higher Coins -> Better Ratings -> Faster Completion Time
    leaderboard.sort((a, b) => {
        if (b.coins !== a.coins) return b.coins - a.coins;
        if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
        const speedA = a.avgSpeed === 'N/A' ? 999999 : parseFloat(a.avgSpeed);
        const speedB = b.avgSpeed === 'N/A' ? 999999 : parseFloat(b.avgSpeed);
        return speedA - speedB;
    });
    


    const personalContainer = document.getElementById('worker-personal-performance');
    if (userRole === 'worker' && personalContainer) {
        personalContainer.classList.remove('hidden');
        const myStats = leaderboard.find(w => Object.keys(workerStats).find(key => workerStats[key] === w) === currentUser.username);
        const myRank = leaderboard.findIndex(w => Object.keys(workerStats).find(key => workerStats[key] === w) === currentUser.username) + 1;
        
        document.getElementById('personal-resolved').textContent = myStats ? myStats.resolved : 0;
        if (document.getElementById('personal-rating')) {
            document.getElementById('personal-rating').textContent = myStats ? myStats.avgRating + ' ★' : '0.0 ★';
        }
        if (document.getElementById('personal-coins')) {
            document.getElementById('personal-coins').textContent = myStats ? myStats.coins.toLocaleString() : '0';
        }
        document.getElementById('personal-rank').textContent = myRank > 0 ? '#' + myRank : '-';
        
        // Gamification Rank XP Bar based on worker coins
        const myCoins = myStats ? myStats.coins : 0;
        let pct = 0;
        let nextRank = '';
        if (myCoins < 50000) {
            pct = Math.min(100, Math.round((myCoins / 50000) * 100));
            nextRank = 'Silver Badge';
        } else if (myCoins < 100000) {
            pct = Math.min(100, Math.round(((myCoins - 50000) / 50000) * 100));
            nextRank = 'Gold Badge';
        } else {
            pct = 100;
            nextRank = 'Max Rank (Gold Badge)';
        }
        
        const pctEl = document.getElementById('rank-progress-pct');
        const fillEl = document.getElementById('rank-progress-fill');
        const textEl = document.getElementById('rank-progress-text');
        
        if (pctEl) pctEl.textContent = pct + '%';
        if (fillEl) fillEl.style.width = pct + '%';
        if (textEl) {
            textEl.innerHTML = nextRank === 'Max Rank (Gold Badge)' ? `<strong>Max Rank achieved!</strong>` : `Progress to <strong>${nextRank}</strong>`;
        }
        
        if (false) {
        document.getElementById('personal-speed').textContent = myStats && myStats.avgSpeed !== 'N/A' ? myStats.avgSpeed + 'h' : 'N/A';
        document.getElementById('personal-rank').textContent = myRank > 0 && (myStats && myStats.resolved > 0) ? '#' + myRank : '-';
        // Gamification Rank XP Bar
        const resolvedCount = myStats ? myStats.resolved : 0;
        let nextTarget = 5;
        let rankName = 'Professional';
        if (resolvedCount >= 10) { nextTarget = 20; rankName = 'Legendary'; }
        else if (resolvedCount >= 5) { nextTarget = 10; rankName = 'Elite Worker'; }
        
        const pct = Math.min(100, Math.round((resolvedCount / nextTarget) * 100));
        const pctEl = document.getElementById('rank-progress-pct');
        const fillEl = document.getElementById('rank-progress-fill');
        const textEl = document.getElementById('rank-progress-text');
        
        if (pctEl) pctEl.textContent = pct + '%';
        if (fillEl) fillEl.style.width = pct + '%';
        if (textEl) textEl.innerHTML = `Progress to <strong>${rankName === 'Professional' ? 'Elite Worker' : (rankName === 'Elite Worker' ? 'Legendary' : 'Max Rank')}</strong>`;

    }
        const titleEl = document.getElementById('leaderboard-title');
        if(titleEl) titleEl.textContent = 'My Performance & Leaderboard';
    } else if (personalContainer) {
        personalContainer.classList.add('hidden');
        const titleEl = document.getElementById('leaderboard-title');
        if(titleEl) titleEl.textContent = 'Worker Leaderboard';
    }

    // Render rows
    if (leaderboard.length === 0) {
        container.innerHTML = '<tr><td colspan="6" style="padding:24px; text-align:center;" class="text-muted">No worker performance data available yet.</td></tr>';
        return;
    }

    leaderboard.forEach((w, idx) => {
        const rank = idx + 1;
        const topRatedTag = (w.avgRating >= 4.5 && w.resolved > 0) ? `<span class="top-rated-tag" style="margin-left: 8px;">Top Rated Worker</span>` : '';
        const avatarEl = w.avatar ? `<img src="${w.avatar}" style="width:32px; height:32px; border-radius:50%; object-fit:cover;" />` : `<div style="width:32px; height:32px; border-radius:50%; background:var(--primary-glow); display:flex; align-items:center; justify-content:center; font-weight:bold; color:var(--primary); font-size:12px;">${w.name.charAt(0)}</div>`;

        let badge = '<span class="badge badge-bronze-rank"><span class="material-icons-outlined" style="font-size:12px;vertical-align:middle;">military_tech</span> Bronze Rank</span>';
        if (w.isBanned) {
            badge = '<span class="badge" style="background:var(--danger); color:white; font-weight:bold;">SUSPENDED</span>';
        } else if (w.coins >= 100000) {
            badge = '<span class="badge badge-gold-rank"><span class="material-icons-outlined" style="font-size:12px;vertical-align:middle;">military_tech</span> Gold Rank</span>';
        } else if (w.coins >= 50000) {
            badge = '<span class="badge badge-silver-rank"><span class="material-icons-outlined" style="font-size:12px;vertical-align:middle;">military_tech</span> Silver Rank</span>';
        }

        const username = w.username || Object.keys(workerStats).find(key => workerStats[key] === w);

        const row = `
            <tr style="border-bottom: 1px solid var(--border); transition: background 0.3s; cursor:pointer;" class="leaderboard-row" data-username="${username}">
                <td style="padding: 16px; font-weight: 700; color: ${rank <= 3 && w.resolved > 0 ? 'var(--accent)' : 'var(--text-muted)'};">#${rank}</td>
                <td style="padding: 16px;">
                    <div style="display:flex; align-items:center; gap:10px;">
                        ${avatarEl}
                        <span style="font-weight: 600;">${w.name}</span>
                        ${topRatedTag}
                    </div>
                </td>
                <td style="padding: 16px; font-weight: 600; color: var(--success);">${w.resolved}</td>
                <td style="padding: 16px; font-weight: 700; color: var(--accent);">🪙 ${w.coins.toLocaleString()}</td>
                <td style="padding: 16px; color: #fbbf24; font-weight: bold;">★ ${w.avgRating.toFixed(1)}</td>
                <td style="padding: 16px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        ${badge}
                        <button class="btn-icon view-wp-btn" data-username="${username}" title="View Profile" style="padding:4px; opacity:0.6;"><span class="material-icons-outlined" style="font-size:18px;">visibility</span></button>
                    </div>
                </td>
            </tr>
        `;
        container.innerHTML += row;
    });

    if (false) {
        leaderboard.forEach((w, idx) => {
        const rank = idx + 1;
        let badge = '<span class="badge" style="background:rgba(255,255,255,0.1);">Professional</span>';
        if (rank === 1 && w.resolved > 0) badge = '<span class="badge" style="background:#fbbf24; color:#000; font-weight:bold;">🏆 TOP PERFORMER</span>';
        else if (rank === 2 && w.resolved > 0) badge = '<span class="badge" style="background:#94a3b8; color:#000;">🥈 SILVER MEDAL</span>';
        else if (rank === 3 && w.resolved > 0) badge = '<span class="badge" style="background:#b45309; color:#fff;">🥉 BRONZE MEDAL</span>';
        else if (w.score > 50) badge = '<span class="badge" style="background:var(--success);">ELITE</span>';

        const username = Object.keys(workerStats).find(key => workerStats[key] === w);

        const row = `
            <tr style="border-bottom: 1px solid var(--border); transition: background 0.3s; cursor:pointer;" class="leaderboard-row" data-username="${username}">
                <td style="padding: 16px; font-weight: 700; color: ${rank <= 3 && w.resolved > 0 ? 'var(--accent)' : 'var(--text-muted)'};">#${rank}</td>
                <td style="padding: 16px;">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <div style="width:32px; height:32px; border-radius:50%; background:var(--primary-glow); display:flex; align-items:center; justify-content:center; font-weight:bold; color:var(--primary); font-size:12px;">${w.name.charAt(0)}</div>
                        ${w.name}
                    </div>
                </td>
                <td style="padding: 16px; font-weight: 600; color: var(--success);">${w.resolved}</td>
                <td style="padding: 16px; color: var(--text-muted); font-size:0.85rem;">${w.avgSpeed === 'N/A' ? 'N/A' : w.avgSpeed + 'h'}</td>
                <td style="padding: 16px;">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <div style="flex:1; height:6px; background:var(--border); border-radius:3px; overflow:hidden; max-width:100px;">
                            <div style="width:${Math.min(w.score, 100)}%; height:100%; background:linear-gradient(90deg, var(--primary), var(--accent));"></div>
                        </div>
                        <span style="font-weight:bold; color:var(--accent);">${w.score}</span>
                    </div>
                </td>
                <td style="padding: 16px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        ${badge}
                        <button class="btn-icon view-wp-btn" data-username="${username}" title="View Profile" style="padding:4px; opacity:0.6;"><span class="material-icons-outlined" style="font-size:18px;">visibility</span></button>
                    </div>
                </td>
            </tr>
        `;
        container.innerHTML += row;
    });
    }

    // Add listeners
    container.querySelectorAll('.leaderboard-row').forEach(row => {
        row.onclick = (e) => {
            const username = e.currentTarget.dataset.username;
            const item = leaderboard.find(w => w.username === username || Object.keys(workerStats).find(k => workerStats[k] === w) === username);
            openWorkerProfileModal(username, item || workerStats[username]);
        };
    });
}

function openWorkerProfileModal(username, stats) {
    const user = aura_users[username];
    if (!user) return;

    document.getElementById('wp-name').textContent = user.name;
    document.getElementById('wp-username').textContent = username;
    document.getElementById('wp-dept').textContent = user.department || 'General';
    document.getElementById('wp-phone').textContent = user.mobile || '+91 98765 43210';
    document.getElementById('wp-resolved').textContent = stats.resolved;
    if (document.getElementById('wp-rating')) {
        document.getElementById('wp-rating').textContent = stats.avgRating.toFixed(1) + ' ★';
    }
    if (document.getElementById('wp-coins')) {
        document.getElementById('wp-coins').textContent = stats.coins.toLocaleString();
    }
    document.getElementById('wp-warnings').textContent = user.warnings || 0;

    const bannedStatusEl = document.getElementById('wp-banned-status');
    if (bannedStatusEl) {
        bannedStatusEl.style.display = user.isBanned ? 'flex' : 'none';
    }

    // Set avatar
    const avatarEl = document.getElementById('wp-avatar');
    if (avatarEl) {
        if (user.avatar) {
            avatarEl.innerHTML = `<img src="${user.avatar}" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;" />`;
        } else {
            avatarEl.textContent = user.name.charAt(0);
        }
    }

    // Progression Badge
    let badgeText = 'Bronze Rank';
    let badgeColor = 'var(--accent-glow)';
    if (user.isBanned) {
        badgeText = 'SUSPENDED';
        badgeColor = 'var(--danger)';
    } else if (stats.coins >= 100000) {
        badgeText = 'Gold Rank';
        badgeColor = '#fbbf24';
    } else if (stats.coins >= 50000) {
        badgeText = 'Silver Rank';
        badgeColor = '#94a3b8';
    }
    
    const badgeEl = document.getElementById('wp-badge');
    badgeEl.textContent = badgeText;
    badgeEl.style.background = badgeColor;
    badgeEl.style.color = (badgeText === 'Gold Rank' || badgeText === 'Silver Rank') ? '#000' : '#fff';

    // XP progress fill
    const myCoins = stats.coins || 0;
    let pct = 0;
    let rankText = 'Bronze Rank';
    if (myCoins < 50000) {
        pct = Math.min(100, Math.round((myCoins / 50000) * 100));
        rankText = `Progress to Silver Rank: ${pct}%`;
    } else if (myCoins < 100000) {
        pct = Math.min(100, Math.round(((myCoins - 50000) / 50000) * 100));
        rankText = `Progress to Gold Rank: ${pct}%`;
    } else {
        pct = 100;
        rankText = 'Max Rank (Gold Rank)';
    }
    document.getElementById('wp-score-text').textContent = rankText;
    document.getElementById('wp-score-fill').style.width = `${pct}%`;

    // Admin Controls visibility and status
    const adminControls = document.getElementById('admin-worker-controls');
    if (adminControls) {
        if (currentUser && currentUser.role === 'admin') {
            adminControls.classList.remove('hidden');
            // Bind inputs and buttons
            document.getElementById('admin-adjust-coins-val').value = '';
            document.getElementById('admin-adjust-coins-reason').value = '';
            
            const btnBan = document.getElementById('btn-admin-ban-worker');
            if (btnBan) {
                if (user.isBanned) {
                    btnBan.textContent = 'Unsuspend Worker';
                    btnBan.style.background = 'var(--success)';
                } else {
                    btnBan.textContent = 'Suspend Worker';
                    btnBan.style.background = 'var(--danger)';
                }
                
                // Remove previous listener to avoid multiple fires
                btnBan.onclick = (e) => {
                    e.stopPropagation();
                    const action = user.isBanned ? 'unsuspend' : 'suspend';
                    if (confirm(`Are you sure you want to ${action} worker ${username}?`)) {
                        user.isBanned = !user.isBanned;
                        localStorage.setItem('aura_users', JSON.stringify(aura_users));
                        if (typeof db !== 'undefined') {
                            db.collection('users').doc(username).set({ isBanned: user.isBanned }, { merge: true })
                                .catch(err => console.error(err));
                        }
                        showToast(`Worker ${username} has been ${user.isBanned ? 'suspended' : 'unsuspended'}.`, 'success');
                        addActivityLog('admin_action', `Worker ${username} has been ${user.isBanned ? 'suspended' : 'unsuspended'} by Admin.`);
                        openWorkerProfileModal(username, stats);
                        renderLeaderboard();
                    }
                };
            }

            const btnWarn = document.getElementById('btn-admin-warn-worker');
            if (btnWarn) {
                btnWarn.onclick = (e) => {
                    e.stopPropagation();
                    if (confirm(`Are you sure you want to issue a warning to worker ${username}?`)) {
                        if (!user.warnings) user.warnings = 0;
                        user.warnings++;
                        localStorage.setItem('aura_users', JSON.stringify(aura_users));
                        if (typeof db !== 'undefined') {
                            db.collection('users').doc(username).set({ warnings: user.warnings }, { merge: true })
                                .catch(err => console.error(err));
                        }
                        showToast(`Warning issued to worker ${username}.`, 'warning');
                        addActivityLog('admin_action', `Warning issued to worker ${username} by Admin. Total warnings: ${user.warnings}`);
                        createNotification(username, `Warning: You have received a formal warning. Total warnings: ${user.warnings}`);
                        openWorkerProfileModal(username, stats);
                        renderLeaderboard();
                    }
                };
            }

            const btnCoins = document.getElementById('btn-admin-adjust-coins');
            if (btnCoins) {
                btnCoins.onclick = (e) => {
                    e.stopPropagation();
                    const valInput = document.getElementById('admin-adjust-coins-val');
                    const reasonInput = document.getElementById('admin-adjust-coins-reason');
                    const amount = parseInt(valInput.value);
                    const reason = reasonInput.value.trim() || 'Admin manual adjustment';
                    
                    if (isNaN(amount) || amount === 0) {
                        showToast('Please enter a valid non-zero amount of coins.', 'error');
                        return;
                    }
                    
                    window.adjustWorkerCoins(username, amount, reason);
                    showToast(`Successfully adjusted worker coins by ${amount >= 0 ? '+' : ''}${amount.toLocaleString()}.`, 'success');
                    
                    // Re-fetch stats object or reload modal
                    const currentCoins = user.coins || 0;
                    stats.coins = currentCoins;
                    openWorkerProfileModal(username, stats);
                    renderLeaderboard();
                };
            }
        } else {
            adminControls.classList.add('hidden');
        }
    }

    document.getElementById('worker-profile-modal').classList.remove('hidden');
}

if (false) {
function openWorkerProfileModal(username, stats) {
    const user = aura_users[username];
    if (!user) return;

    document.getElementById('wp-name').textContent = user.name;
    document.getElementById('wp-username').textContent = username;
    document.getElementById('wp-dept').textContent = user.department || 'General';
    document.getElementById('wp-phone').textContent = user.mobile || '+91 98765 43210';
    document.getElementById('wp-resolved').textContent = stats.resolved || 0;
    if (document.getElementById('wp-completion')) {
        document.getElementById('wp-completion').textContent = (stats.completionPct || 0) + '%';
    }
    document.getElementById('wp-speed').textContent = stats.avgSpeed === 'N/A' ? 'N/A' : stats.avgSpeed + 'h';
    document.getElementById('wp-score-text').textContent = `Score: ${stats.score}`;
    document.getElementById('wp-score-fill').style.width = `${Math.min(stats.score, 100)}%`;
    document.getElementById('wp-avatar').textContent = user.name.charAt(0);

    let badgeText = 'Professional';
    let badgeColor = 'rgba(255,255,255,0.1)';
    if (stats.score > 80) { badgeText = 'LEGENDARY'; badgeColor = '#fbbf24'; }
    else if (stats.score > 50) { badgeText = 'ELITE WORKER'; badgeColor = 'var(--success)'; }
    
    const badgeEl = document.getElementById('wp-badge');
    badgeEl.textContent = badgeText;
    badgeEl.style.background = badgeColor;
    badgeEl.style.color = (badgeText === 'LEGENDARY') ? '#000' : '#fff';

    document.getElementById('worker-profile-modal').classList.remove('hidden');
}
}

// Add close handler for worker profile
document.addEventListener('click', (e) => {
    if (e.target.closest('#close-worker-profile')) {
        document.getElementById('worker-profile-modal').classList.add('hidden');
    }
});

// Modal handling (Admin)
function openAdminModal(id) {
    const c = complaints.find(x => x.id === id);
    if (!c) return;

    let needsSave = false;
    if (c.messages) {
        c.messages.forEach(m => {
            if (m.sender === 'User' && !m.read) {
                m.read = true;
                needsSave = true;
            }
        });
    }
    
    if (c.workerMessage && !c.workerMessageRead) {
        c.workerMessageRead = true;
        needsSave = true;
    }
    
    if (needsSave) saveComplaints();

    document.getElementById('modal-title').textContent = `Manage ${c.id}`;
    document.getElementById('modal-user').textContent = c.user;
    
    const detailsEl = document.getElementById('modal-user-details');
    if (detailsEl) {
        if (c.profile) {
            detailsEl.innerHTML = `Name: ${c.profile.name}<br>Phone: ${c.profile.phone}<br>Email: ${c.profile.email}<br>Address: ${c.profile.address}`;
        } else {
            detailsEl.textContent = 'No profile details provided.';
        }
    }

    document.getElementById('modal-desc').textContent = c.text;
    
    const locationEl = document.getElementById('modal-location');
    if (locationEl) locationEl.textContent = c.location || 'Not provided';
    const photoContainer = document.getElementById('modal-photo-container');
    if (photoContainer) {
        photoContainer.innerHTML = '<h3>Evidence Verification</h3>';
        photoContainer.style.display = 'flex';
        photoContainer.style.gap = '12px';
        photoContainer.style.flexWrap = 'wrap';

        const beforeDiv = document.createElement('div');
        beforeDiv.style.flex = '1';
        beforeDiv.style.minWidth = '140px';
        beforeDiv.innerHTML = `<p style="font-size:0.75rem; margin-bottom:4px;">Before (User)</p>${c.userPhoto ? `<img src="${c.userPhoto}" style="width:100%; height:100px; object-fit:cover; border-radius:6px; cursor:pointer;" onclick="window.openFullscreenImage('${c.userPhoto}')">` : '<div style="height:100px; background:rgba(255,255,255,0.05); display:flex; align-items:center; justify-content:center; border-radius:6px; color:#666;">No Image</div>'}`;
        
        const afterDiv = document.createElement('div');
        afterDiv.style.flex = '1';
        afterDiv.style.minWidth = '140px';
        afterDiv.innerHTML = `<p style="font-size:0.75rem; margin-bottom:4px;">After (Worker)</p>${c.adminPhoto ? `<img src="${c.adminPhoto}" style="width:100%; height:100px; object-fit:cover; border-radius:6px; cursor:pointer;" onclick="window.openFullscreenImage('${c.adminPhoto}')">` : '<div style="height:100px; background:rgba(255,255,255,0.05); display:flex; align-items:center; justify-content:center; border-radius:6px; color:#666;">Pending</div>'}`;

        photoContainer.appendChild(beforeDiv);
        photoContainer.appendChild(afterDiv);
    }

    const workerSelect = document.getElementById('modal-worker-assign');
    if (workerSelect && workerSelect.tagName === 'SELECT') {
        workerSelect.innerHTML = '<option value="">Select a worker...</option>';
        Object.keys(aura_users).forEach(u => {
            const profile = aura_users[u];
            if (profile && profile.role === 'worker') {
                // Filter workers by department if admin is siloed
                if (currentUser && currentUser.role === 'admin' && currentUser.department && currentUser.department !== 'All') {
                    if (profile.department !== currentUser.department) return;
                }
                const opt = document.createElement('option');
                opt.value = u;
                opt.textContent = `${profile.name} (${u})`;
                workerSelect.appendChild(opt);
            }
        });
        workerSelect.value = c.workerAssigned || '';
    } else if (workerSelect) {
        workerSelect.value = c.workerAssigned || '';
    }
    document.getElementById('modal-admin-photo').value = '';

    document.getElementById('modal-dept').textContent = `Dept: ${c.department}`;
    document.getElementById('modal-urgency').textContent = `Priority: ${c.urgency}`;

    // SLA Calculation
    const submittedDate = new Date(c.timestamp);
    const now = new Date();
    const diffHours = Math.floor((now - submittedDate) / (1000 * 60 * 60));
    const slaElement = document.getElementById('modal-sla');
    if (diffHours > SLA_HOURS) {
        slaElement.textContent = `OVERDUE: ${diffHours} hours elapsed (SLA is ${SLA_HOURS}h)`;
        slaElement.className = 'text-danger';
    } else {
        slaElement.textContent = `On Track: ${diffHours} hours elapsed`;
        slaElement.className = 'text-success';
    }

    document.getElementById('modal-status-update').value = c.status;
    
    // Chat Rendering
    renderChatBox('admin-chat-box', c.messages);
    document.getElementById('admin-chat-input').value = '';
    
    // Unbind previous onclick to prevent multiple sends
    const btnAdminSend = document.getElementById('btn-admin-send-chat');
    const newBtnAdminSend = btnAdminSend.cloneNode(true);
    btnAdminSend.parentNode.replaceChild(newBtnAdminSend, btnAdminSend);
    
    newBtnAdminSend.onclick = () => {
        const text = document.getElementById('admin-chat-input').value.trim();
        if (text) {
            sendMessage(c.id, text, 'Admin');
            document.getElementById('admin-chat-input').value = '';
            // Realtime update triggers re-render if we had React, but here we can just append or re-render
            const updatedC = complaints.find(x => x.id === c.id);
            renderChatBox('admin-chat-box', updatedC.messages);
        }
    };

    document.getElementById('admin-modal').classList.remove('hidden');

    document.getElementById('btn-save-status').onclick = async () => {
        const oldStatus = c.status;
        const status = document.getElementById('modal-status-update').value;
        const workerEl = document.getElementById('modal-worker-assign'); const worker = workerEl ? workerEl.value : c.workerAssigned;
        const adminImgFile = document.getElementById('modal-admin-photo').files[0];

        // Mandatory Verification for Resolution
        if (status === 'Resolved' && oldStatus !== 'Resolved') {
            if (!c.userPhoto) {
                showToast('Resolution Failed: User "Before" photo is missing for verification.', 'error');
                return;
            }
            if (!c.adminPhoto && !adminImgFile) {
                showToast('Resolution Failed: Worker "After" photo is missing for verification.', 'error');
                return;
            }
            showToast('Verification Successful! Complaint Resolution Approved.', 'success');
            c.resolvedAt = new Date().toISOString();
        }

        const oldWorker = c.workerAssigned;
        
        c.status = status;
        c.workerAssigned = worker;
        
        if (oldStatus !== status) {
            addActivityLog('status', `Status updated to ${status} for ${c.id}`, c.id);
        }
        if (oldWorker !== worker && worker) {
            addActivityLog('assignment', `Worker ${worker} assigned to ${c.id}`, c.id);
        }

        if (adminImgFile) {
            try {
                c.adminPhoto = await fileToBase64(adminImgFile);
            } catch(e) { console.error('Admin image read error', e); }
        }

        saveComplaints();
        
        if (oldStatus !== c.status) {
            createNotification(c.user, `Your complaint ${c.id} status was updated to ${c.status}.`);
            const dot = document.getElementById('notif-dot');
            if(dot) dot.classList.remove('hidden');
        }

        document.getElementById('admin-modal').classList.add('hidden');
        refreshActiveViews();
        showToast('Changes saved successfully!', 'success');
    };
}

// User Chat Modal Handling
function openUserChatModal(id) {
    const c = complaints.find(x => x.id === id);
    if (!c) return;
    
    if (c.messages) {
        c.messages.forEach(m => {
            if (m.sender === 'Admin') m.read = true;
        });
        saveComplaints();
    }
    
    document.getElementById('chat-complaint-id').textContent = `ID: ${c.id} | Dept: ${c.department}`;
    renderChatBox('user-chat-box', c.messages);
    document.getElementById('user-chat-input').value = '';
    
    // Unbind previous onclick
    const btnUserSend = document.getElementById('btn-user-send-chat');
    const newBtnUserSend = btnUserSend.cloneNode(true);
    btnUserSend.parentNode.replaceChild(newBtnUserSend, btnUserSend);
    
    newBtnUserSend.onclick = () => {
        const text = document.getElementById('user-chat-input').value.trim();
        if (text) {
            sendMessage(c.id, text, 'User');
            document.getElementById('user-chat-input').value = '';
            const updatedC = complaints.find(x => x.id === c.id);
            renderChatBox('user-chat-box', updatedC.messages);
        }
    };
    
    document.getElementById('user-chat-modal').classList.remove('hidden');
    document.getElementById('close-user-chat').onclick = () => {
        document.getElementById('user-chat-modal').classList.add('hidden');
    };
}

function sendQueryMessage(queryId, text, sender) {
    const q = contacts.find(x => String(x.id) === String(queryId));
    if (!q) return;
    if (!q.messages) q.messages = [];
    
    if (q.messages.length === 0 && q.adminReply) {
        q.messages.push({ sender: 'Admin', text: q.adminReply, timestamp: new Date(q.timestamp).toISOString(), read: true });
        delete q.adminReply;
    }

    q.messages.push({
        sender: sender,
        text: text,
        timestamp: new Date().toISOString(),
        read: false
    });
    
    saveContacts();
    if (userRole === 'admin' && typeof renderAdminQueries === 'function') renderAdminQueries();
    if (userRole === 'user' && typeof renderUserQueries === 'function') renderUserQueries();
}

function openQueryChatModal(id) {
    const q = contacts.find(x => String(x.id) === String(id));
    if (!q) return;
    
    if (!q.messages) q.messages = [];
    if (q.messages.length === 0 && q.adminReply) {
        q.messages.push({ sender: 'Admin', text: q.adminReply, timestamp: new Date(q.timestamp).toISOString(), read: true });
        delete q.adminReply;
    }

    q.messages.forEach(m => {
        if (userRole === 'admin' && m.sender === 'User') m.read = true;
        if (userRole === 'user' && m.sender === 'Admin') m.read = true;
    });
    saveContacts();
    
    document.getElementById('chat-query-id').textContent = `Query ID: ${q.id} | Subject: ${q.subject}`;
    renderChatBox('query-chat-box', q.messages);
    document.getElementById('query-chat-input').value = '';
    
    const btnSend = document.getElementById('btn-query-send-chat');
    const newBtnSend = btnSend.cloneNode(true);
    btnSend.parentNode.replaceChild(newBtnSend, btnSend);
    
    newBtnSend.onclick = () => {
        const text = document.getElementById('query-chat-input').value.trim();
        if (text) {
            const senderName = userRole === 'admin' ? 'Admin' : 'User';
            sendQueryMessage(q.id, text, senderName);
            document.getElementById('query-chat-input').value = '';
            const updatedQ = contacts.find(x => String(x.id) === String(q.id));
            renderChatBox('query-chat-box', updatedQ.messages);
        }
    };
    
    document.getElementById('query-chat-modal').classList.remove('hidden');
    document.getElementById('close-query-chat').onclick = () => {
        document.getElementById('query-chat-modal').classList.add('hidden');
    };
}

// Chat Messaging Logic
function sendMessage(complaintId, text, sender) {
    const c = complaints.find(x => x.id === complaintId);
    if (!c) return;
    if (!c.messages) c.messages = [];
    
    c.messages.push({
        sender,
        text,
        timestamp: new Date().toISOString(),
        read: false
    });
    
    saveComplaints();
    
    // Create notifications for the recipient
    if (sender === 'Admin' && c.user) {
        createNotification(c.user, `Admin sent a new message on your complaint ${c.id}`);
        // This makes the dot red immediately for the user if they are on the same browser/app state
        document.getElementById('notif-dot').classList.remove('hidden');
    } else if (sender === 'User') {
        // Here we could notify admin, but admin might not have a profile, or we notify all admins. 
        // We'll use the dummy admin notification flow or just ignore for admin right now since admin checks manually.
    }
}

function renderChatBox(containerId, messages) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';
    
    if (!messages || messages.length === 0) {
        container.innerHTML = '<p class="text-muted" style="text-align:center; font-size: 0.9rem; margin-top: auto; margin-bottom: auto;">No messages yet. Start the conversation!</p>';
        return;
    }
    
    messages.forEach(msg => {
        const div = document.createElement('div');
        const isSelf = (userRole === 'admin' && msg.sender === 'Admin') || (userRole === 'user' && msg.sender === 'User');
        const className = isSelf ? (userRole === 'user' ? 'chat-msg user' : 'chat-msg admin') : (userRole === 'user' ? 'chat-msg admin' : 'chat-msg user');
        div.className = className;
        
        let readReceipt = isSelf ? `<span class="material-icons-outlined" style="font-size: 14px; color: ${msg.read ? '#34B7F1' : '#999'}; vertical-align: middle; margin-left: 4px;">done_all</span>` : '';
        
        div.innerHTML = `
            <div style="font-size: 0.75rem; opacity: 0.7; margin-bottom: 2px;">${msg.sender} • ${new Date(msg.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}${readReceipt}</div>
            <div>${msg.text}</div>
        `;
        container.appendChild(div);
    });
    
    // Scroll to bottom
    container.scrollTop = container.scrollHeight;
}

// Speech Recognition
function setupSpeechRecognition() {
    const micBtn = document.getElementById('btn-mic');
    const textArea = document.getElementById('complaint-text');
    const langSelect = document.getElementById('lang-select');

    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
        micBtn.style.display = 'none';
        return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;

    micBtn.addEventListener('click', () => {
        if (micBtn.classList.contains('recording')) {
            recognition.stop();
        } else {
            recognition.lang = langSelect.value;
            recognition.start();
            micBtn.classList.add('recording');
        }
    });

    recognition.onresult = async (event) => {
        const transcript = event.results[0][0].transcript;
        
        let finalTranscript = transcript;
        if (langSelect.value && langSelect.value !== 'en') {
            showToast('Translating voice to English...', 'info');
            finalTranscript = `[Translated from ${langSelect.value}] ` + transcript;
        }
        
        textArea.value += (textArea.value ? ' ' : '') + finalTranscript;
        micBtn.classList.remove('recording');

        // Auto-run AI on voice
        const aiResult = await analyzeComplaintAI(transcript);
        if (aiResult.department !== 'Other') {
            document.getElementById('complaint-department').value = aiResult.department;
            showToast(`Voice AI detected Dept: ${aiResult.department}`, 'info');
        }
        if (aiResult.urgency === 'Critical' || aiResult.urgency === 'High') {
            document.getElementById('complaint-priority').value = aiResult.urgency === 'Critical' ? 'Urgent' : 'High';
            showToast(`Voice AI marked Priority as ${document.getElementById('complaint-priority').value}`, 'warning');
        }
    };

    recognition.onerror = (event) => {
        micBtn.classList.remove('recording');
        showToast('Microphone error: ' + event.error, 'error');
    };

    recognition.onend = () => {
        micBtn.classList.remove('recording');
    };
}

// Utilities
function saveComplaints() {
    try {
        localStorage.setItem('aura_complaints', JSON.stringify(complaints));
    } catch (e) {
        console.warn('Failed to save to localStorage:', e);
    }
    
    // Firebase real backend sync
    if (typeof db !== 'undefined') {
        try {
            complaints.forEach(c => {
                db.collection('complaints').doc(c.id).set(c, { merge: true }).catch(e => console.error(e));
            });
        } catch (e) {
            console.warn('Firebase error:', e);
        }
    }
}

function saveContacts() {
    try {
        localStorage.setItem('aura_contacts', JSON.stringify(contacts));
    } catch (e) {
        console.warn('Failed to save contacts to localStorage:', e);
    }
    
    if (typeof db !== 'undefined') {
        try {
            const validDocs = contacts.filter(c => c.id);
            for (let i = 0; i < validDocs.length; i += 450) {
                const chunk = validDocs.slice(i, i + 450);
                const batch = db.batch();
                chunk.forEach(c => {
                    batch.set(db.collection('contacts').doc(c.id), c, { merge: true });
                });
                batch.commit().catch(e => console.error(e));
            }
        } catch (e) {
            console.warn('Firebase error:', e);
        }
    }
}

function adjustWorkerCoins(workerUsername, amount, reason, complaintId = null) {
    if (!workerUsername || !aura_users[workerUsername]) return;
    
    const user = aura_users[workerUsername];
    if (user.coins === undefined) user.coins = 0;
    
    const oldCoins = user.coins;
    user.coins = Math.max(0, user.coins + amount);
    const newCoins = user.coins;
    const diff = newCoins - oldCoins;
    
    localStorage.setItem('aura_users', JSON.stringify(aura_users));
    if (typeof db !== 'undefined') {
        db.collection('users').doc(workerUsername).set({ coins: user.coins }, { merge: true })
            .catch(err => console.error("Firebase error saving coins:", err));
    }
    
    // Log activity
    if (typeof addActivityLog === 'function') {
        if (complaintId) {
            addActivityLog('coins', `${user.name || workerUsername} ${diff >= 0 ? 'gained' : 'lost'} ${Math.abs(diff).toLocaleString()} coins: ${reason}`, complaintId);
        } else {
            addActivityLog('coins', `${user.name || workerUsername} ${diff >= 0 ? 'gained' : 'lost'} ${Math.abs(diff).toLocaleString()} coins: ${reason}`);
        }
    }
    
    // Send notification
    let msg = `You received a coin update: ${diff >= 0 ? '+' : ''}${diff.toLocaleString()} coins. Reason: ${reason}`;
    if (typeof createNotification === 'function') {
        createNotification(workerUsername, msg);
    }
    
    // Trigger animated coin popup if positive and logged-in
    if (currentUser && currentUser.username === workerUsername && diff > 0) {
        showCoinPopup(diff, reason);
    }
}

function showCoinPopup(coins, text = "You Earned Coins!") {
    const popup = document.createElement('div');
    popup.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(9, 9, 14, 0.85);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 9999;
        font-family: 'Outfit', sans-serif;
    `;
    
    let coinsHTML = '';
    for (let i = 0; i < 20; i++) {
        const left = Math.random() * 80 + 10;
        const delay = Math.random() * 1.5;
        const size = Math.random() * 20 + 24;
        coinsHTML += `
            <div class="falling-coin" style="
                left: ${left}%;
                animation-delay: ${delay}s;
                font-size: ${size}px;
            ">🪙</div>
        `;
    }
    
    popup.innerHTML = `
        <div style="position: absolute; width: 100%; height: 100%; pointer-events: none; overflow: hidden;">
            ${coinsHTML}
        </div>
        <div class="coin-popup-card">
            <div style="font-size: 5rem; line-height: 1; margin-bottom: 20px; animation: pulse 2s infinite;">🪙</div>
            <h2 style="color: #fbbf24; font-size: 2.2rem; font-weight: 800; margin-bottom: 8px; text-shadow: 0 0 10px rgba(251, 191, 36, 0.5);">+${coins.toLocaleString()}</h2>
            <p style="color: #fff; font-size: 1.1rem; font-weight: 600; margin-bottom: 24px;">${text}</p>
            <button class="btn-primary glow-btn" style="background: linear-gradient(90deg, #fbbf24, #f59e0b); border: none; color: #000; font-weight: bold; width: 100%; padding: 12px; border-radius: 8px; cursor:pointer;" onclick="this.closest('.coin-popup-card').parentNode.remove();">Awesome!</button>
        </div>
    `;
    
    document.body.appendChild(popup);
}

function renderWorkerTasks() {
    const container = document.getElementById('worker-tasks-grid');
    if(!container) return;
    container.innerHTML = '';

    const myTasks = complaints.filter(c => c.workerAssigned === currentUser.username && c.status !== 'Resolved' && c.status !== 'Rejected');
    const resolvedTasks = complaints.filter(c => c.workerAssigned === currentUser.username && c.status === 'Resolved').length;
    const totalTasks = complaints.filter(c => c.workerAssigned === currentUser.username).length;
    const progressPercent = totalTasks > 0 ? Math.round((resolvedTasks / totalTasks) * 100) : 0;

    const completedEl = document.getElementById('worker-stat-completed');
    const totalEl = document.getElementById('worker-stat-total');
    const percentEl = document.getElementById('worker-progress-percent');
    const fillEl = document.getElementById('worker-progress-fill');

    if (completedEl) completedEl.textContent = resolvedTasks;
    if (totalEl) totalEl.textContent = totalTasks;
    if (percentEl) percentEl.textContent = `${progressPercent}%`;
    if (fillEl) fillEl.style.width = `${progressPercent}%`;

    if (myTasks.length === 0) {
        container.innerHTML = '<p class="text-muted" style="grid-column: 1/-1; text-align: center; padding: 40px;">You have no active tasks. Great job!</p>';
        return;
    }

    myTasks.forEach(c => {
        const div = document.createElement('div');
        const deleteBtnHTML = '';
        div.innerHTML = createCardHTML(c, false, false, false);
        
        const actionsDiv = document.createElement('div');
        actionsDiv.style.marginTop = '16px';
        actionsDiv.style.display = 'flex';
        actionsDiv.style.flexDirection = 'column';
        actionsDiv.style.gap = '12px';

        const tAccept = currentLang === 'hi' ? 'कार्य स्वीकारें और शुरू करें' : currentLang === 'ta' ? 'பணியை ஏற்று தொடங்கு' : currentLang === 'ml' ? 'ചുമതല സ്വീകരിക്കുക' : currentLang === 'kn' ? 'ಕಾರ್ಯ ಸ್ವೀಕರಿಸಿ ಮತ್ತು ಪ್ರಾರಂಭಿಸಿ' : 'Accept Task & Start Working';
        const tAdminComm = currentLang === 'hi' ? 'व्यवस्थापक संचार' : currentLang === 'ta' ? 'நிர்வாகத் தொடர்பு' : currentLang === 'ml' ? 'അഡ്മിൻ ആശയവിനിമയം' : currentLang === 'kn' ? 'ನಿರ್ವಾಹಕ ಸಂವಹನ' : 'ADMIN COMMUNICATION';
        const tSentMsg = currentLang === 'hi' ? 'भेजा गया संदेश:' : currentLang === 'ta' ? 'அனுப்பப்பட்ட செய்தி:' : currentLang === 'ml' ? 'അയച്ച സന്ദേശം:' : currentLang === 'kn' ? 'ಕಳುಹಿಸಿದ ಸಂದೇಶ:' : 'Sent Message:';
        const tProg = currentLang === 'hi' ? 'पूर्णता प्रगति' : currentLang === 'ta' ? 'முடித்தல் முன்னேற்றம்' : currentLang === 'ml' ? 'പൂർത്തീകരണ പുരോഗതി' : currentLang === 'kn' ? 'ಪೂರ್ಣಗೊಳಿಸುವಿಕೆಯ ಪ್ರಗತಿ' : 'Completion Progress';
        const tAddUpdate = currentLang === 'hi' ? 'व्यवस्थापक के लिए स्थिति अद्यतन...' : currentLang === 'ta' ? 'நிர்வாகத்திற்கான நிலை புதுப்பிப்பு...' : currentLang === 'ml' ? 'അഡ്മിനിനായുള്ള സ്റ്റാറ്റസ് അപ്‌ഡേറ്റ്...' : currentLang === 'kn' ? 'ನಿರ್ವಾಹಕರಿಗಾಗಿ ಸ್ಥಿತಿ ನವೀಕರಣ...' : 'Add a status update for Admin...';
        const tSendAdmin = currentLang === 'hi' ? 'व्यवस्थापक को भेजें' : currentLang === 'ta' ? 'நிர்வாகிக்கு அனுப்பு' : currentLang === 'ml' ? 'അഡ്മിന് അയയ്ക്കുക' : currentLang === 'kn' ? 'ನಿರ್ವಾಹಕರಿಗೆ ಕಳುಹಿಸಿ' : 'Send Message to Admin';
        const tUploadProof = currentLang === 'hi' ? 'समाधान का प्रमाण अपलोड करें' : currentLang === 'ta' ? 'தீர்வு ஆதாரத்தை பதிவேற்று' : currentLang === 'ml' ? 'പരിഹാര തെളിവ് അപ്‌ലോഡ് ചെയ്യുക' : currentLang === 'kn' ? 'ರೆಸಲ್ಯೂಶನ್ ಪುರಾವೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ' : 'Upload Proof of Resolution (Multiple)';
        const tNoFiles = currentLang === 'hi' ? 'कोई फ़ाइल नहीं' : currentLang === 'ta' ? 'கோப்புகள் இல்லை' : currentLang === 'ml' ? 'ഫയലുകളില്ല' : currentLang === 'kn' ? 'ಯಾವುದೇ ಫೈಲ್‌ಗಳಿಲ್ಲ' : 'No files selected';
        const tResolve = currentLang === 'hi' ? 'कार्य हल करें और सिक्के प्राप्त करें' : currentLang === 'ta' ? 'பணியை முடித்து நாணயங்களை பெறு' : currentLang === 'ml' ? 'ചുമതല പരിഹരിച്ച് നാണയങ്ങൾ നേടുക' : currentLang === 'kn' ? 'ಕಾರ್ಯವನ್ನು ಪರಿಹರಿಸಿ ಮತ್ತು ನಾಣ್ಯಗಳನ್ನು ಪಡೆಯಿರಿ' : 'Resolve Task & Claim Coins';
        const tCritical = currentLang === 'hi' ? 'महत्वपूर्ण कार्य' : currentLang === 'ta' ? 'முக்கியமான பணி' : currentLang === 'ml' ? 'നിർണായക ചുമതല' : currentLang === 'kn' ? 'ನಿರ್ಣಾಯಕ ಕಾರ್ಯ' : 'CRITICAL TASK';
        const tAssigned = currentLang === 'hi' ? 'पर सौंपा गया:' : currentLang === 'ta' ? 'ஒதுக்கப்பட்டது:' : currentLang === 'ml' ? 'നിയോഗിച്ച സമയം:' : currentLang === 'kn' ? 'ನಿಯೋಜಿಸಲಾಗಿದೆ:' : 'Assigned at:';
        const tImmAction = currentLang === 'hi' ? 'तत्काल कार्रवाई आवश्यक है। कृपया जल्द हल करें।' : currentLang === 'ta' ? 'உடனடி நடவடிக்கை தேவை. விரைவில் தீர்க்கவும்.' : currentLang === 'ml' ? 'ഉടനടി നടപടി ആവശ്യമാണ്. വേഗത്തിൽ പരിഹരിക്കുക.' : currentLang === 'kn' ? 'ತಕ್ಷಣದ ಕ್ರಮದ ಅಗತ್ಯವಿದೆ. ದಯವಿಟ್ಟು ಶೀಘ್ರವಾಗಿ ಪರಿಹರಿಸಿ.' : 'Immediate action required. Please resolve ASAP.';
        const tPendingAppr = currentLang === 'hi' ? 'व्यवस्थापक अनुमोदन लंबित' : currentLang === 'ta' ? 'நிர்வாக ஒப்புதல் நிலுவையில் உள்ளது' : currentLang === 'ml' ? 'അഡ്മിൻ അംഗീകാരം കാത്തിരിക്കുന്നു' : currentLang === 'kn' ? 'ನಿರ್ವಾಹಕ ಅನುಮೋದನೆ ಬಾಕಿ ಇದೆ' : 'PENDING ADMIN APPROVAL';
        const tPendingDesc = currentLang === 'hi' ? 'आपने इस कार्य को पूर्ण चिह्नित किया है। व्यवस्थापक द्वारा समीक्षा की प्रतीक्षा है।' : currentLang === 'ta' ? 'நீங்கள் இந்தப் பணியை முடித்ததாகக் குறித்துள்ளீர்கள். நிர்வாகியின் மதிப்பாய்வுக்காகக் காத்திருக்கிறது.' : currentLang === 'ml' ? 'നിങ്ങൾ ഈ ജോലി പൂർത്തിയായതായി അടയാളപ്പെടുത്തി. അഡ്മിൻ അവലോകനത്തിനായി കാത്തിരിക്കുന്നു.' : currentLang === 'kn' ? 'ನೀವು ಈ ಕಾರ್ಯವನ್ನು ಪೂರ್ಣಗೊಳಿಸಿದ್ದೀರಿ ಎಂದು ಗುರುತಿಸಿದ್ದೀರಿ. ನಿರ್ವಾಹಕರ ವಿಮರ್ಶೆಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.' : 'You have marked this task as complete. Waiting for Admin to review and approve the resolution.';

        if (c.status === 'Assigned') {
            actionsDiv.innerHTML = `
                <button class="btn-primary btn-accept" data-id="${c.id}" style="padding: 10px; font-size: 0.9rem;">${tAccept}</button>
            `;
        } else if (c.status === 'In Progress') {
            let existingMsgHTML = '';
            if (c.workerMessage) {
                const tickColor = c.workerMessageRead ? '#34B7F1' : '#9ca3af';
                existingMsgHTML = `
                    <div style="background: rgba(255,255,255,0.05); padding: 10px; border-radius: 8px; margin-bottom: 12px; border: 1px solid var(--border);">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <strong style="font-size: 0.8rem; color: var(--accent);">${tSentMsg}</strong>
                            <span class="material-icons-outlined" style="font-size: 16px; color: ${tickColor};" title="${c.workerMessageRead ? 'Read by Admin' : 'Delivered'}">done_all</span>
                        </div>
                        <span style="font-size: 0.85rem; color: var(--text-muted); display: block; word-break: break-word;">${c.workerMessage}</span>
                    </div>
                `;
            }

            actionsDiv.innerHTML = `
                <div class="glass-panel" style="padding: 12px; background: rgba(0,0,0,0.1);">
                    <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 8px; font-weight: bold;">${tAdminComm}</div>
                    ${existingMsgHTML}
                    
                    <div style="margin-bottom: 12px;">
                        <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:4px;">
                            <span>${tProg}</span>
                            <span id="pct-val-${c.id}">${c.completionPercent || 0}%</span>
                        </div>
                        <input type="range" class="completion-slider full-width" data-id="${c.id}" min="0" max="100" step="5" value="${c.completionPercent || 0}">
                    </div>

                    <textarea id="worker-msg-${c.id}" class="glass-input full-width" placeholder="${tAddUpdate}" rows="2" style="margin-bottom: 8px; font-size: 0.85rem;"></textarea>
                    <button class="btn-secondary btn-send-msg full-width" data-id="${c.id}" style="margin-bottom: 8px; font-size: 0.85rem; padding: 6px;">${tSendAdmin}</button>
                    
                    <div class="upload-group" style="margin-bottom: 8px;">
                        <label class="upload-btn" style="padding:6px 12px; font-size:12px; width: 100%; justify-content: center;">
                            <span class="material-icons-outlined">add_a_photo</span> ${tUploadProof}
                            <input type="file" id="proof-${c.id}" accept="image/*,video/*" multiple hidden>
                        </label>
                        <div id="proof-count-${c.id}" style="font-size: 0.75rem; text-align: center; color: var(--text-muted); margin-top: 4px;">${tNoFiles}</div>
                    </div>
                    <button class="btn-primary btn-resolve" data-id="${c.id}" style="padding: 10px; font-size: 0.9rem; width: 100%;">${tResolve}</button>
                </div>
            `;
        } else if (c.status === 'Pending Approval') {
            actionsDiv.innerHTML = `
                <div class="glass-panel" style="padding: 12px; background: rgba(0,0,0,0.1); border: 1px solid var(--warning);">
                    <div style="font-size: 0.8rem; color: var(--warning); margin-bottom: 8px; font-weight: bold; display:flex; align-items:center; gap:4px;">
                        <span class="material-icons-outlined" style="font-size: 16px;">pending_actions</span> ${tPendingAppr}
                    </div>
                    <p style="font-size: 0.85rem; color: var(--text-muted);">${tPendingDesc}</p>
                </div>
            `;
        }

        if (c.urgency === 'Critical' || c.urgency === 'High') {
            const critDiv = document.createElement('div');
            critDiv.style.cssText = 'background: rgba(239, 68, 68, 0.1); border-left: 4px solid var(--danger); padding: 12px; margin-bottom: 12px; border-radius: 4px;';
            const assignedTime = c.assignedAt ? new Date(c.assignedAt).toLocaleString() : new Date(c.timestamp).toLocaleString();
            critDiv.innerHTML = `
                <div style="display:flex; align-items:center; gap:8px; color:var(--danger); font-weight:bold; font-size:0.9rem; margin-bottom:4px;">
                    <span class="material-icons-outlined" style="font-size:18px;">warning</span> ${tCritical}
                </div>
                <div style="font-size:0.8rem; color:var(--text-muted);">${tAssigned} ${assignedTime}</div>
                <div style="font-size:0.85rem; margin-top:4px; font-weight:500;">${tImmAction}</div>
            `;
            actionsDiv.insertBefore(critDiv, actionsDiv.firstChild);
        }

        const card = div.firstElementChild;
        // Inject archive button into card header meta if possible
        const headerMeta = card.querySelector('.card-header');
        if (headerMeta) {
            const btnWrap = document.createElement('div');
            btnWrap.innerHTML = deleteBtnHTML;
            if (btnWrap.firstElementChild) {
                headerMeta.appendChild(btnWrap.firstElementChild);
            }
        }

        card.appendChild(actionsDiv);
        container.appendChild(card);
    });

    // Event listeners
    container.querySelectorAll('.btn-accept').forEach(btn => {
        btn.onclick = (e) => {
            const c = complaints.find(x => x.id === e.target.dataset.id);
            if(c) {
                c.status = 'In Progress';
                c.inProgressAt = new Date().toISOString();
                saveComplaints();
                refreshActiveViews();
                showToast('Task accepted and in progress.', 'success');
            }
        };
    });

    container.querySelectorAll('.completion-slider').forEach(slider => {
        slider.oninput = (e) => {
            const id = e.target.dataset.id;
            const pctValEl = document.getElementById(`pct-val-${id}`);
            if (pctValEl) pctValEl.textContent = e.target.value + '%';
        };
        slider.onchange = (e) => {
            const id = e.target.dataset.id;
            const c = complaints.find(x => x.id === id);
            if(c) {
                c.completionPercent = parseInt(e.target.value);
                c.workerMessage = `Progress updated to ${c.completionPercent}%`;
                c.workerMessageRead = false;
                saveComplaints();
                showToast(`Progress sent to Admin: ${c.completionPercent}%`, 'info');
            }
        };
    });

    container.querySelectorAll('input[type="file"][id^="proof-"]').forEach(input => {
        input.onchange = (e) => {
            const id = e.target.id.split('-')[1];
            const countEl = document.getElementById(`proof-count-${id}`);
            if (countEl) {
                const count = e.target.files.length;
                countEl.textContent = count > 0 ? `${count} file(s) selected` : 'No files selected';
            }
        };
    });

    container.querySelectorAll('.btn-resolve').forEach(btn => {
        btn.onclick = async (e) => {
            const id = e.target.dataset.id;
            const c = complaints.find(x => x.id === id);
            if(c) {
                const fileInput = document.getElementById(`proof-${id}`);
                const msgInput = document.getElementById(`worker-msg-${id}`);
                
                if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
                    showToast('Resolution Failed: Please upload proof of resolution.', 'error');
                    return;
                }

                c.status = 'Resolved';
                c.resolvedAt = new Date().toISOString();
                c.completionPercent = 100;
                
                if (msgInput && msgInput.value.trim()) {
                    c.workerMessage = msgInput.value.trim();
                } else {
                    c.workerMessage = "Task resolved successfully.";
                }
                c.workerMessageRead = false;
                
                try {
                    c.adminPhotos = [];
                    // Limit to first 3 files to avoid hitting localstorage quota limits too quickly
                    const files = Array.from(fileInput.files).slice(0, 3);
                    for(let f of files) {
                        const b64 = await compressAndWatermarkImage(f, currentUser.name);
                        c.adminPhotos.push(b64);
                    }
                } catch(err) { console.error('Error compressing images', err); }

                // Instantly grant coins and process SLA
                if (!c.rewardGiven && !c.completionCoinsAwarded && c.workerAssigned) {
                    c.rewardGiven = true;
                    c.completionCoinsAwarded = true; // Legacy compatibility
                    window.adjustWorkerCoins(c.workerAssigned, 10000, `Completed Complaint #${c.id}`, c.id);

                    // Automatic SLA penalty rules
                    const submittedDate = new Date(c.timestamp);
                    const resolvedDate = new Date(c.resolvedAt);
                    const elapsedHours = (resolvedDate - submittedDate) / (1000 * 60 * 60);

                    if (elapsedHours > 48) { // Over SLA (48 hours)
                        let penalty = 0;
                        let reason = '';
                        const lateHours = elapsedHours - 48;
                        
                        if (lateHours > 48) { // 3+ days late past SLA
                            penalty = -5000;
                            reason = `Resolution delayed by 3+ days past SLA for Complaint #${c.id}`;
                        } else if (lateHours > 24) { // 2 days late past SLA
                            penalty = -2500;
                            reason = `Resolution delayed by 2 days past SLA for Complaint #${c.id}`;
                        } else { // 1 day late past SLA
                            penalty = -1000;
                            reason = `Resolution delayed by 1 day past SLA for Complaint #${c.id}`;
                        }
                        
                        if (penalty < 0 && !c.penaltyApplied) {
                            c.penaltyApplied = true;
                            window.adjustWorkerCoins(c.workerAssigned, penalty, reason, c.id);
                        }
                    }
                }

                saveComplaints();
                
                refreshActiveViews();
                showToast('Task resolved successfully and coins awarded!', 'success');
            }
        };
    });

    container.querySelectorAll('.btn-send-msg').forEach(btn => {
        btn.onclick = (e) => {
            const id = e.target.dataset.id;
            const c = complaints.find(x => x.id === id);
            if(c) {
                const msgInput = document.getElementById(`worker-msg-${id}`);
                if (msgInput && msgInput.value.trim()) {
                    c.workerMessage = msgInput.value.trim();
                    c.workerMessageRead = false;
                    saveComplaints();
                    showToast('Message sent to Admin', 'success');
                    msgInput.value = '';
                    renderWorkerTasks();
                } else {
                    showToast('Message is empty', 'warning');
                }
            }
        };
    });

    // btn-archive-task listener removed
    
    initWorkerMap();
}

function renderWorkerArchive() {
    const container = document.getElementById('worker-archive-grid');
    if(!container) return;
    container.innerHTML = '';

    const archiveTasks = complaints.filter(c => c.workerAssigned === currentUser.username && (c.status === 'Resolved' || c.status === 'Rejected'));

    if (archiveTasks.length === 0) {
        container.innerHTML = '<p class="text-muted" style="grid-column: 1/-1; text-align: center; padding: 40px;">No history found.</p>';
        return;
    }

    archiveTasks.sort((a,b) => new Date(b.resolvedAt || b.timestamp) - new Date(a.resolvedAt || a.timestamp));

    archiveTasks.forEach(c => {
        const div = document.createElement('div');
        div.innerHTML = createCardHTML(c, false, false, false);
        container.appendChild(div.firstElementChild);
    });
}

function showCongratsPopup(complaint) {
    const modal = document.getElementById('congrats-modal');
    if (!modal) return;
    
    // Calculate new rank based on solved count
    const solvedCount = complaints.filter(c => c.workerAssigned === currentUser.username && c.status === 'Resolved').length;
    let rank = 'PROFESSIONAL';
    if (solvedCount >= 10) rank = 'LEGENDARY';
    else if (solvedCount >= 5) rank = 'ELITE WORKER';
    
    document.getElementById('new-rank-name').textContent = rank;
    document.getElementById('congrats-text').textContent = `You've just completed task ${complaint.id}! Your impact is making a difference.`;
    
    modal.classList.remove('hidden');
}

// Close Congrats Handler
document.addEventListener('click', (e) => {
    if (e.target.closest('#close-congrats')) {
        document.getElementById('congrats-modal').classList.add('hidden');
    }
});

// Refresh Archive Handler
document.addEventListener('click', (e) => {
    if (e.target.closest('#btn-refresh-archive')) {
        renderWorkerArchive();
        showToast('Archive refreshed.', 'success');
    }
});

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span class="material-icons-outlined">${type === 'success' ? 'check_circle' : (type === 'warning' ? 'warning' : 'error')}</span> ${message}`;

    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

function submitComplaint() {
    const name = document.getElementById("name").value;
    const issue = document.getElementById("issue").value;

    db.collection("complaints").add({
        name: name,
        issue: issue,
        status: "Pending"
    })
    .then(() => {
        alert("Complaint Submitted ✅");
    });
}

// --- AI Chatbot Feature ---

const chatbotFab = document.getElementById('chatbot-fab');
const chatbotModal = document.getElementById('chatbot-modal');
const closeChatbotModal = document.getElementById('close-chatbot-modal');
const chatbotMessages = document.getElementById('chatbot-messages');
const chatbotFileInput = document.getElementById('chatbot-file-input');
const chatbotActionSection = document.getElementById('chatbot-action-section');
const btnChatbotApprove = document.getElementById('btn-chatbot-approve');
const btnChatbotRetry = document.getElementById('btn-chatbot-retry');

let currentChatbotImage = null;
let currentChatbotAnalysis = null;

if (chatbotFab && chatbotModal) {
    chatbotFab.addEventListener('click', () => {
        chatbotModal.classList.remove('hidden');
    });

    closeChatbotModal.addEventListener('click', () => {
        chatbotModal.classList.add('hidden');
    });

    chatbotFileInput.addEventListener('change', async (e) => {
        if (!e.target.files || e.target.files.length === 0) return;
        
        const deptSelect = document.getElementById('chatbot-department-select');
        const explicitDept = deptSelect ? deptSelect.value : '';
        if (!explicitDept) {
            showToast(currentLang === 'ta' ? 'முதலில் ஒரு துறையைத் தேர்ந்தெடுக்கவும்.' : (currentLang === 'hi' ? 'कृपया पहले एक विभाग का चयन करें।' : (currentLang === 'ml' ? 'ആദ്യം ഒരു വകുപ്പ് തിരഞ്ഞെടുക്കുക.' : (currentLang === 'kn' ? 'ದಯವಿಟ್ಟು ಮೊದಲು ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.' : 'Please select a department first.'))), 'warning');
            chatbotFileInput.value = '';
            return;
        }
        
        const file = e.target.files[0];
        try {
            const base64Img = await compressImage(file);
            currentChatbotImage = base64Img;
            
            appendChatMsg('user', `<img src="${base64Img}" style="max-width: 100%; border-radius: 8px;">`);
            appendChatMsg('ai', currentLang === 'ta' ? 'படத்தை பகுப்பாய்வு செய்கிறது... காத்திருக்கவும்.' : (currentLang === 'hi' ? 'छवि का विश्लेषण किया जा रहा है... कृपया प्रतीक्षा करें।' : (currentLang === 'ml' ? 'ചിത്രം വിശകലനം ചെയ്യുന്നു... ദയവായി കാത്തിരിക്കുക.' : (currentLang === 'kn' ? 'ಚಿತ್ರವನ್ನು ವಿಶ್ಲೇಷಿಸಲಾಗುತ್ತಿದೆ... ದಯವಿಟ್ಟು ನಿರೀಕ್ಷಿಸಿ.' : 'Analyzing image... Please wait.'))));
            
            document.getElementById('chatbot-upload-section').classList.add('hidden');
            
            const base64Data = base64Img.split(',')[1];
            const result = await analyzeImageMock(base64Data, file.type, file.name, explicitDept);
            
            if (result && result.department) {
                currentChatbotAnalysis = result;
                if (currentLang === 'ta') {
                    appendChatMsg('ai', `<strong>கண்டறியப்பட்ட துறை:</strong> ${result.department}<br><strong>விளக்கம்:</strong><br>${result.description.replace('\n', '<br>')}`);
                } else if (currentLang === 'hi') {
                    appendChatMsg('ai', `<strong>पहचाना गया विभाग:</strong> ${result.department}<br><strong>विवरण:</strong><br>${result.description.replace('\n', '<br>')}`);
                } else if (currentLang === 'ml') {
                    appendChatMsg('ai', `<strong>കണ്ടെത്തിയ വകുപ്പ്:</strong> ${result.department}<br><strong>വിവരണം:</strong><br>${result.description.replace('\n', '<br>')}`);
                } else if (currentLang === 'kn') {
                    appendChatMsg('ai', `<strong>ಪತ್ತೆಯಾದ ಇಲಾಖೆ:</strong> ${result.department}<br><strong>ವಿವರಣೆ:</strong><br>${result.description.replace('\n', '<br>')}`);
                } else {
                    appendChatMsg('ai', `<strong>Detected Department:</strong> ${result.department}<br><strong>Description:</strong><br>${result.description.replace('\n', '<br>')}`);
                }
                chatbotActionSection.classList.remove('hidden');
            } else {
                appendChatMsg('ai', currentLang === 'ta' 
                    ? 'மன்னிக்கவும், இந்தப் படத்தில் தொடர்புடைய புகாரை என்னால் தெளிவாகக் கண்டறிய முடியவில்லை. தயவுசெய்து வேறு புகைப்படத்தை முயற்சிக்கவும்.' 
                    : (currentLang === 'hi'
                        ? 'क्षमा करें, मैं इस छवि में संबंधित शिकायत की स्पष्ट रूप से पहचान नहीं कर सका। कृपया कोई दूसरा फ़ोटो आज़माएं।'
                        : (currentLang === 'ml'
                            ? 'ക്ഷമിക്കണം, ഈ ചിത്രത്തിൽ ബന്ധപ്പെട്ട പരാതി എനിക്ക് വ്യക്തമായി കണ്ടെത്താൻ കഴിഞ്ഞില്ല. ദയവായി മറ്റൊരു ഫോട്ടോ ശ്രമിക്കുക.'
                            : (currentLang === 'kn'
                                ? 'ಕ್ಷಮಿಸಿ, ಈ ಚಿತ್ರದಲ್ಲಿ ಸಂಬಂಧಿತ ದೂರನ್ನು ನನಗೆ ಸ್ಪಷ್ಟವಾಗಿ ಗುರುತಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಬೇರೊಂದು ಫೋಟೋ ಪ್ರಯತ್ನಿಸಿ.'
                                : 'Sorry, I couldn\'t clearly identify a related complaint in this image. Please try another photo.'))));
                document.getElementById('chatbot-upload-section').classList.remove('hidden');
            }
        } catch (err) {
            console.error('Chatbot AI Error:', err);
            appendChatMsg('ai', currentLang === 'ta' 
                ? 'படத்தை பகுப்பாய்வு செய்யும் போது பிழை ஏற்பட்டது.' 
                : (currentLang === 'hi'
                    ? 'छवि का विश्लेषण करते समय एक त्रुटि हुई।'
                    : (currentLang === 'ml'
                        ? 'ചിത്രം വിശകലനം ചെയ്യുമ്പോൾ ഒരു പിശക് സംഭവിച്ചു.'
                        : (currentLang === 'kn'
                            ? 'ಚಿತ್ರವನ್ನು ವಿಶ್ಲೇಷಿಸುವಾಗ ದೋಷ ಸಂಭವಿಸಿದೆ.'
                            : 'An error occurred while analyzing the image.'))));
            document.getElementById('chatbot-upload-section').classList.remove('hidden');
        }
        
        chatbotFileInput.value = '';
    });

    btnChatbotRetry.addEventListener('click', () => {
        chatbotActionSection.classList.add('hidden');
        document.getElementById('chatbot-upload-section').classList.remove('hidden');
        appendChatMsg('ai', currentLang === 'ta' ? 'தயவுசெய்து புதிய புகைப்படத்தை பதிவேற்றவும்.' : (currentLang === 'hi' ? 'कृपया एक नया फोटो अपलोड करें।' : (currentLang === 'ml' ? 'ദയവായി ഒരു പുതിയ ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക.' : (currentLang === 'kn' ? 'ದಯವಿಟ್ಟು ಹೊಸ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.' : 'Please upload a new photo.'))));
        currentChatbotImage = null;
        currentChatbotAnalysis = null;
    });

    btnChatbotApprove.addEventListener('click', async () => {
        if (!currentChatbotAnalysis || !currentChatbotImage) return;
        if (!currentUser) {
            showToast(currentLang === 'ta' ? 'புகாரை சமர்ப்பிக்க உள்நுழையவும்.' : (currentLang === 'hi' ? 'शिकायत दर्ज करने के लिए कृपया लॉग इन करें।' : (currentLang === 'ml' ? 'പരാതി നൽകാൻ ലോഗിൻ ചെയ്യുക.' : (currentLang === 'kn' ? 'ದೂರು ಸಲ್ಲಿಸಲು ದಯವಿಟ್ಟು ಲಾಗಿನ್ ಮಾಡಿ.' : 'Please login to submit a complaint.'))), 'warning');
            chatbotModal.classList.add('hidden');
            return;
        }

        const deptSelect = document.getElementById('complaint-department');
        let deptFound = false;
        for (let i = 0; i < deptSelect.options.length; i++) {
            if (deptSelect.options[i].value === currentChatbotAnalysis.department) {
                deptSelect.selectedIndex = i;
                deptFound = true;
                break;
            }
        }
        if (!deptFound) {
            deptSelect.value = "Other";
            document.getElementById('custom-dept-group').classList.remove('hidden');
            document.getElementById('custom-department').value = currentChatbotAnalysis.department;
        } else {
            document.getElementById('custom-dept-group').classList.add('hidden');
        }

        document.getElementById('complaint-text').value = currentChatbotAnalysis.description;
        
        try {
            let arr = currentChatbotImage.split(','), mime = arr[0].match(/:(.*?);/)[1],
                bstr = atob(arr[1]), n = bstr.length, u8arr = new Uint8Array(n);
            while(n--){
                u8arr[n] = bstr.charCodeAt(n);
            }
            let aiFile = new File([u8arr], "ai_image.jpg", {type:mime});
            const dt = new DataTransfer();
            dt.items.add(aiFile);
            document.getElementById('complaint-image').files = dt.files;
            document.getElementById('upload-status-img').textContent = "ai_image.jpg";
        } catch(e) {
            console.error("Error setting image file:", e);
        }

        chatbotModal.classList.add('hidden');
        chatbotActionSection.classList.add('hidden');
        document.getElementById('chatbot-upload-section').classList.remove('hidden');
        currentChatbotImage = null;
        currentChatbotAnalysis = null;
        chatbotMessages.innerHTML = `
            <div class="chat-msg ai" style="align-self: flex-start; background: var(--glass-bg); padding: 10px 14px; border-radius: 12px; border-bottom-left-radius: 2px; max-width: 85%; font-size: 0.9rem; border: 1px solid var(--border);">
                ${currentLang === 'ta' ? 'இது ஒரு AI Chatbot, புகாரை பதிவு செய்ய உதவுகிறது. பிரச்சனையைக் காட்டும் புகைப்படத்தை பதிவேற்றவும்.' : (currentLang === 'hi' ? 'यह एक एआई चैटबॉट है जो आपको शिकायत दर्ज करने में मदद करता है। समस्या का एक फोटो अपलोड करें, और मैं स्वचालित रूप से आपके लिए शिकायत का मसौदा तैयार करने के लिए इसका विश्लेषण करूँगा।' : (currentLang === 'ml' ? 'ഇതൊരു എഐ ചാറ്റ്ബോട്ട് ആണ്, പരാതി രേഖപ്പെടുത്താൻ ഇത് നിങ്ങളെ സഹായിക്കും. പ്രശ്നം കാണിക്കുന്ന ഒരു ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക.' : (currentLang === 'kn' ? 'ಇದು ಎಐ ಚಾಟ್‌ಬಾಟ್ ಆಗಿದ್ದು, ದೂರು ದಾಖಲಿಸಲು ಇದು ನಿಮಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ. ಸಮಸ್ಯೆ ತೋರಿಸುವ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.' : 'This is an AI Chatbot that helps you enter a complaint. Upload a photo of the issue, and I will analyze it to draft a complaint for you automatically.')))}
            </div>
        `;
        
        showToast(currentLang === 'ta' ? 'புகார் விவரங்கள் பெறப்பட்டன! சமர்ப்பிக்கப்படுகிறது...' : (currentLang === 'hi' ? 'शिकायत का विवरण प्राप्त हुआ! सबमिट किया जा रहा है...' : (currentLang === 'ml' ? 'പരാതി വിവരങ്ങൾ ലഭിച്ചു! സമർപ്പിക്കുന്നു...' : (currentLang === 'kn' ? 'ದೂರು ವಿವರಗಳನ್ನು ಪಡೆಯಲಾಗಿದೆ! ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...' : 'Complaint details captured! Submitting...'))), 'success');
        
        // Auto-submit removed
        
        if(userRole === 'user') {
            document.querySelector('.nav-item[data-target="user-submit"]')?.click();
        }
    });
}

function appendChatMsg(role, htmlContent) {
    const div = document.createElement('div');
    div.className = `chat-msg ${role}`;
    div.style.cssText = `
        padding: 10px 14px; border-radius: 12px; max-width: 85%; font-size: 0.9rem; border: 1px solid var(--border);
        ${role === 'ai' ? 'align-self: flex-start; background: var(--glass-bg); border-bottom-left-radius: 2px;' : 'align-self: flex-end; background: rgba(255,255,255,0.1); border-bottom-right-radius: 2px;'}
    `;
    div.innerHTML = htmlContent;
    chatbotMessages.appendChild(div);
    chatbotMessages.scrollTop = chatbotMessages.scrollHeight;
}

async function analyzeImageMock(base64Image, mimeType, fileName = '', explicitDept = '') {
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    const optionsEn = {
        "Public Department": [
            "A large pothole on the main road causing traffic disruption.",
            "The road surface is severely damaged and needs urgent repair.",
            "A broken pavement is making it difficult for pedestrians to walk."
        ],
        "Water Department": [
            "A severe water leak from a broken pipe on the sidewalk.",
            "Drinking water supply has been contaminated in this area.",
            "An open drainage is overflowing onto the street."
        ],
        "Electricity Department": [
            "A broken street light that has been unlit for days.",
            "A dangerous hanging electrical wire near the residential area.",
            "Frequent power outages and voltage fluctuations."
        ],
        "Municipal Department": [
            "Uncollected garbage piled up near the residential area.",
            "Public bins are overflowing and causing a bad odor.",
            "Stray animal menace in the neighborhood."
        ],
        "Other": [
            "An unidentified public nuisance requiring official attention.",
            "A general civic issue affecting the local community."
        ]
    };
    
    const optionsTa = {
        "Public Department": [
            "பிரதான சாலையில் உள்ள பெரிய பள்ளத்தால் போக்குவரத்து பாதிப்பு.",
            "சாலையின் மேற்பரப்பு கடுமையாக சேதமடைந்துள்ளது, அவசர பழுது தேவை.",
            "உடைந்த நடைபாதையால் பாதசாரிகள் நடக்க சிரமப்படுகின்றனர்."
        ],
        "Water Department": [
            "நடைபாதையில் உடைந்த குழாயிலிருந்து கடுமையான தண்ணீர் கசிவு.",
            "இப்பகுதியில் குடிநீர் விநியோகம் மாசடைந்துள்ளது.",
            "திறந்த சாக்கடை தெருவில் பெருக்கெடுத்து ஓடுகிறது."
        ],
        "Electricity Department": [
            "பல நாட்களாக எரியாத உடைந்த தெரு விளக்கு.",
            "குடியிருப்பு பகுதிக்கு அருகே ஆபத்தான நிலையில் தொங்கும் மின்கம்பி.",
            "அடிக்கடி மின்தடை மற்றும் மின்னழுத்த ஏற்ற இறக்கங்கள்."
        ],
        "Municipal Department": [
            "குடியிருப்பு பகுதிக்கு அருகே குப்பைகள் குவிந்து கிடக்கின்றன.",
            "பொது குப்பைத் தொட்டிகள் நிரம்பி துர்நாற்றம் வீசுகிறது.",
            "அக்கம் பக்கத்தில் தெரு விலங்குகளின் தொல்லை."
        ],
        "Other": [
            "அதிகாரிகளின் கவனம் தேவைப்படும் அடையாளம் காணப்படாத பொது இடையூறு.",
            "உள்ளூர் சமூகத்தை பாதிக்கும் பொதுவான குடிமைப் பிரச்சினை."
        ]
    };

    const fname = fileName.toLowerCase();
    let predictedDept = "Other";
    
    if (explicitDept && optionsEn[explicitDept]) {
        predictedDept = explicitDept;
    } else if (fname.includes('road') || fname.includes('pothole') || fname.includes('bridge') || fname.includes('street')) {
        predictedDept = "Public Department";
    } else if (fname.includes('water') || fname.includes('pipe') || fname.includes('leak') || fname.includes('drain')) {
        predictedDept = "Water Department";
    } else if (fname.includes('electric') || fname.includes('light') || fname.includes('wire') || fname.includes('power')) {
        predictedDept = "Electricity Department";
    } else if (fname.includes('garbage') || fname.includes('trash') || fname.includes('muncipal') || fname.includes('waste') || fname.includes('municipal')) {
        predictedDept = "Municipal Department";
    } else {
        const departments = Object.keys(optionsEn);
        predictedDept = departments[Math.floor(Math.random() * departments.length)];
    }
    
        const optionsMl = {
        "Public Department": [
            "à´ªàµà´°à´§à´¾à´¨ à´±àµ‹à´¡à´¿à´²àµ† à´µà´²à´¿à´¯ à´•àµà´´à´¿ à´—à´¤à´¾à´—à´¤ à´¤à´Ÿà´¸àµà´¸à´®àµà´£àµà´Ÿà´¾à´•àµà´•àµà´¨àµà´¨àµ.",
            "à´±àµ‹à´¡à´¿à´¨àµà´±àµ† à´‰à´ªà´°à´¿à´¤à´²à´‚ à´®àµ‹à´¶à´®à´¾à´¯à´¿ à´¤à´•àµ¼à´¨àµà´¨à´¿à´°à´¿à´•àµà´•àµà´¨àµà´¨àµ, à´…à´Ÿà´¿à´¯à´¨àµà´¤à´° à´…à´±àµà´±à´•àµà´±àµà´±à´ªàµà´ªà´£à´¿ à´†à´µà´¶àµà´¯à´®à´¾à´£àµ.",
            "à´¤à´•àµ¼à´¨àµà´¨ à´¨à´Ÿà´ªàµà´ªà´¾à´¤ à´•à´¾àµ½à´¨à´Ÿà´¯à´¾à´¤àµà´°à´•àµà´•à´¾àµ¼à´•àµà´•àµ à´¬àµà´¦àµà´§à´¿à´®àµà´Ÿàµà´Ÿàµà´£àµà´Ÿà´¾à´•àµà´•àµà´¨àµà´¨àµ."
        ],
        "Water Department": [
            "à´¨à´Ÿà´ªàµà´ªà´¾à´¤à´¯à´¿à´²àµ† à´ªàµŠà´Ÿàµà´Ÿà´¿à´¯ à´ªàµˆà´ªàµà´ªà´¿àµ½ à´¨à´¿à´¨àµà´¨àµ à´¶à´•àµà´¤à´®à´¾à´¯ à´œà´²à´šàµ‹àµ¼à´šàµà´š.",
            "à´ˆ à´ªàµà´°à´¦àµ‡à´¶à´¤àµà´¤àµ† à´•àµà´Ÿà´¿à´µàµ†à´³àµà´³ à´µà´¿à´¤à´°à´£à´‚ à´®à´²à´¿à´¨à´®à´¾à´¯à´¿à´°à´¿à´•àµà´•àµà´¨àµà´¨àµ.",
            "à´¤àµà´±à´¨àµà´¨ à´¡àµà´°àµ†à´¯à´¿à´¨àµ‡à´œàµ à´±àµ‹à´¡à´¿à´²àµ‡à´•àµà´•àµ à´•à´µà´¿à´žàµà´žàµŠà´´àµà´•àµà´¨àµà´¨àµ."
        ],
        "Electricity Department": [
            "à´¦à´¿à´µà´¸à´™àµà´™à´³à´¾à´¯à´¿ à´•à´¤àµà´¤à´¾à´¤àµà´¤ à´ªàµŠà´Ÿàµà´Ÿà´¿à´¯ à´¤àµ†à´°àµà´µàµ à´µà´¿à´³à´•àµà´•àµ.",
            "à´¤à´¾à´®à´¸à´¸àµà´¥à´²à´¤àµà´¤à´¿à´¨àµ à´¸à´®àµ€à´ªà´‚ à´…à´ªà´•à´Ÿà´•à´°à´®à´¾à´¯à´¿ à´¤àµ‚à´™àµà´™à´¿à´•àµà´•à´¿à´Ÿà´•àµà´•àµà´¨àµà´¨ à´µàµˆà´¦àµà´¯àµà´¤ à´•à´®àµà´ªà´¿.",
            "à´‡à´Ÿà´¯àµà´•àµà´•à´¿à´Ÿàµ†à´¯àµà´³àµà´³ à´µàµˆà´¦àµà´¯àµà´¤à´¿ à´¤à´Ÿà´¸àµà´¸à´µàµà´‚ à´µàµ‹àµ¾à´Ÿàµà´Ÿàµ‡à´œàµ à´µàµà´¯à´¤à´¿à´¯à´¾à´¨à´™àµà´™à´³àµà´‚."
        ],
        "Municipal Department": [
            "à´¤à´¾à´®à´¸à´¸àµà´¥à´²à´¤àµà´¤à´¿à´¨àµ à´¸à´®àµ€à´ªà´‚ à´¶àµ‡à´–à´°à´¿à´•àµà´•à´¾à´¤àµà´¤ à´®à´¾à´²à´¿à´¨àµà´¯à´‚ à´•àµà´¨àµà´¨àµà´•àµ‚à´Ÿà´¿à´•àµà´•à´¿à´Ÿà´•àµà´•àµà´¨àµà´¨àµ.",
            "à´ªàµŠà´¤àµ à´®à´¾à´²à´¿à´¨àµà´¯ à´µàµ€à´ªàµà´ªà´•àµ¾ à´¨à´¿à´±à´žàµà´žàµ à´¦àµàµ¼à´—à´¨àµà´§à´‚ à´µà´®à´¿à´•àµà´•àµà´¨àµà´¨àµ.",
            "à´…à´¯àµ½à´ªà´•àµà´•à´¤àµà´¤àµ à´¤àµ†à´°àµà´µàµà´¨à´¾à´¯àµà´•àµà´•à´³àµà´Ÿàµ† à´¶à´²àµà´¯à´‚."
        ],
        "Other": [
            "à´…à´§à´¿à´•à´¾à´°à´¿à´•à´³àµà´Ÿàµ† à´¶àµà´°à´¦àµà´§ à´†à´µà´¶àµà´¯à´®à´¾à´¯ à´ªàµŠà´¤àµ à´¶à´²àµà´¯à´‚.",
            "à´ªàµà´°à´¾à´¦àµ‡à´¶à´¿à´• à´¸à´®àµ‚à´¹à´¤àµà´¤àµ† à´¬à´¾à´§à´¿à´•àµà´•àµà´¨àµà´¨ à´ªàµŠà´¤àµà´µà´¾à´¯ à´ªàµ—à´°à´ªàµà´°à´¶àµà´¨à´‚."
        ]
    };
    
    const optionsKn = {
        "Public Department": [
            "à²®à³à²–à³à²¯ à²°à²¸à³à²¤à³†à²¯à²²à³à²²à²¿à²°à³à²µ à²¦à³Šà²¡à³à²¡ à²—à³à²‚à²¡à²¿ à²¸à²‚à²šà²¾à²°à²•à³à²•à³† à²…à²¡à³à²¡à²¿à²¯à²¾à²—à³à²¤à³à²¤à²¿à²¦à³†.",
            "à²°à²¸à³à²¤à³†à²¯ à²®à³‡à²²à³à²®à³ˆ à²¤à³€à²µà³à²°à²µà²¾à²—à²¿ à²¹à²¾à²¨à²¿à²—à³Šà²³à²—à²¾à²—à²¿à²¦à³†, à²¤à³à²°à³à²¤à³ à²¦à³à²°à²¸à³à²¤à²¿ à²…à²—à²¤à³à²¯à²µà²¿à²¦à³†.",
            "à²’à²¡à³†à²¦ à²•à²¾à²²à³à²¦à²¾à²°à²¿ à²ªà²¾à²¦à²šà²¾à²°à²¿à²—à²³à²¿à²—à³† à²¨à²¡à³†à²¯à²²à³ à²•à²·à³à²Ÿà²•à²°à²µà²¾à²—à³à²¤à³à²¤à²¿à²¦à³†."
        ],
        "Water Department": [
            "à²•à²¾à²²à³à²¦à²¾à²°à²¿à²¯à²²à³à²²à²¿ à²’à²¡à³†à²¦ à²ªà³ˆà²ªà³â€Œà²¨à²¿à²‚à²¦ à²¤à³€à²µà³à²° à²¨à³€à²°à²¿à²¨ à²¸à³‹à²°à²¿à²•à³†.",
            "à²ˆ à²ªà³à²°à²¦à³‡à²¶à²¦à²²à³à²²à²¿ à²•à³à²¡à²¿à²¯à³à²µ à²¨à³€à²°à³ à²•à²²à³à²·à²¿à²¤à²—à³Šà²‚à²¡à²¿à²¦à³†.",
            "à²¤à³†à²°à³†à²¦ à²šà²°à²‚à²¡à²¿ à²°à²¸à³à²¤à³†à²—à³† à²‰à²•à³à²•à²¿ à²¹à²°à²¿à²¯à³à²¤à³à²¤à²¿à²¦à³†."
        ],
        "Electricity Department": [
            "à²¹à²²à²µà³ à²¦à²¿à²¨à²—à²³à²¿à²‚à²¦ à²‰à²°à²¿à²¯à²¦ à²’à²¡à³†à²¦ à²¬à³€à²¦à²¿ à²¦à³€à²ª.",
            "à²µà²¸à²¤à²¿ à²ªà³à²°à²¦à³‡à²¶à²¦ à²¬à²³à²¿ à²…à²ªà²¾à²¯à²•à²¾à²°à²¿à²¯à²¾à²—à²¿ à²¨à³‡à²¤à²¾à²¡à³à²¤à³à²¤à²¿à²°à³à²µ à²µà²¿à²¦à³à²¯à³à²¤à³ à²¤à²‚à²¤à²¿.",
            "à²†à²—à²¾à²—à³à²—à³† à²µà²¿à²¦à³à²¯à³à²¤à³ à²•à²¡à²¿à²¤ à²®à²¤à³à²¤à³ à²µà³‹à²²à³à²Ÿà³‡à²œà³ à²à²°à²¿à²³à²¿à²¤à²—à²³à³."
        ],
        "Municipal Department": [
            "à²µà²¸à²¤à²¿ à²ªà³à²°à²¦à³‡à²¶à²¦ à²¬à²³à²¿ à²µà²¿à²²à³‡à²µà²¾à²°à²¿à²¯à²¾à²—à²¦ à²•à²¸à²¦ à²°à²¾à²¶à²¿.",
            "à²¸à²¾à²°à³à²µà²œà²¨à²¿à²• à²•à²¸à²¦ à²¤à³Šà²Ÿà³à²Ÿà²¿à²—à²³à³ à²¤à³à²‚à²¬à²¿ à²¦à³à²°à³à²µà²¾à²¸à²¨à³† à²¬à³€à²°à³à²¤à³à²¤à²¿à²µà³†.",
            "à²¨à³†à²°à³†à²¹à³Šà²°à³†à²¯à²²à³à²²à²¿ à²¬à³€à²¦à²¿ à²ªà³à²°à²¾à²£à²¿à²—à²³ à²¹à²¾à²µà²³à²¿."
        ],
        "Other": [
            "à²…à²§à²¿à²•à²¾à²°à²¿à²—à²³ à²—à²®à²¨ à²…à²—à²¤à³à²¯à²µà²¿à²°à³à²µ à²¸à²¾à²°à³à²µà²œà²¨à²¿à²• à²‰à²ªà²¦à³à²°à²µ.",
            "à²¸à³à²¥à²³à³€à²¯ à²¸à²®à³à²¦à²¾à²¯à²¦ à²®à³‡à²²à³† à²ªà²°à²¿à²£à²¾à²® à²¬à³€à²°à³à²µ à²¸à²¾à²®à²¾à²¨à³à²¯ à²¨à²¾à²—à²°à²¿à²• à²¸à²®à²¸à³à²¯à³†."
        ]
    };

    const options = currentLang === 'ta' ? optionsTa : (currentLang === 'hi' ? optionsHi : (currentLang === 'ml' ? optionsMl : (currentLang === 'kn' ? optionsKn : optionsEn)));
    const sentences = options[predictedDept];
    const randomDesc = sentences[Math.floor(Math.random() * sentences.length)];
    
    return {
        department: predictedDept,
        description: randomDesc
    };
}

// --- NEW FEATURES LOGIC ---
function updateEmergencyBanner() {
    const banner = document.getElementById('emergency-banner');
    const countEl = document.getElementById('emergency-count');
    if (!banner || !countEl) return;
    
    // Only show for admin role
    if (userRole !== 'admin') {
        banner.classList.add('hidden');
        return;
    }

    // Check for critical complaints that are active and match admin's department
    const critical = complaints.filter(c => {
        const isCritical = (c.urgency === 'Critical' || c.urgency === 'High') && c.status !== 'Resolved' && c.status !== 'Rejected';
        
        // If admin, only show emergency for their department
        if (currentUser && currentUser.department && currentUser.department !== 'All') {
            return isCritical && c.department === currentUser.department;
        }
        return isCritical;
    });

    if (critical.length > 0) {
        countEl.textContent = critical.length;
        banner.classList.remove('hidden');
    } else {
        banner.classList.add('hidden');
    }
}

document.addEventListener('click', (e) => {
    if (e.target.closest('#close-emergency')) {
        document.getElementById('emergency-banner').classList.add('hidden');
    }
});

let workerMap = null;
let workerMarkersGroup = null;

const INDIA_BOUNDS = [[6.75, 68.16], [35.51, 97.40]];

function initWorkerMap() {
    if (typeof L === 'undefined') return;
    const mapEl = document.getElementById('worker-heatmap');
    if (!mapEl || mapEl.offsetParent === null) return; 
    
    if (!workerMap) {
        workerMap = L.map('worker-heatmap', {
            maxBounds: INDIA_BOUNDS,
            maxBoundsViscosity: 1.0
        }).setView([20.5937, 78.9629], 5);
        
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
            attribution: '© OpenStreetMap contributors'
        }).addTo(workerMap);

        workerMarkersGroup = L.markerClusterGroup({
            showCoverageOnHover: false,
            zoomToBoundsOnClick: true,
            spiderfyOnMaxZoom: true
        });
        workerMap.addLayer(workerMarkersGroup);
        
        workerMap.on('click', (e) => {
            const currentZoom = workerMap.getZoom();
            const newZoom = currentZoom < 8 ? 8 : (currentZoom < 12 ? currentZoom + 2 : currentZoom);
            workerMap.flyTo(e.latlng, newZoom);
        });
    }
    
    workerMarkersGroup.clearLayers();
    
    const filterSelect = document.getElementById('worker-map-filter');
    const filter = filterSelect ? filterSelect.value : 'All';

    const workerId = currentUser ? currentUser.username : null;

    const filteredComplaints = complaints.filter(c => {
        if (c.workerAssigned !== workerId) return false;
        
        if (filter !== 'All') {
            return c.status === filter;
        } else {
            return c.status !== 'Resolved' && c.status !== 'Rejected';
        }
    });

    let bounds = [];

    filteredComplaints.forEach(c => {
        if (!c.lat || !c.lng) return;
        
        let markerColor = '#f59e0b'; // Pending
        if (c.status === 'Resolved') markerColor = '#10b981'; // Green
        else if (c.status === 'In Progress') markerColor = '#3b82f6'; // Blue

        const lat = parseFloat(c.lat);
        const lng = parseFloat(c.lng);
        bounds.push([lat, lng]);

        const marker = L.circleMarker([lat, lng], {
            radius: 8,
            fillColor: markerColor,
            color: "#fff",
            weight: 2,
            opacity: 1,
            fillOpacity: 0.8
        });
        
        marker.bindPopup(`
            <div style="color:#333; min-width:180px; font-family:'Outfit', sans-serif;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; border-bottom:1px solid #eee; padding-bottom:4px;">
                    <strong>${c.id}</strong>
                    <span class="badge" style="background:${markerColor}; color:white; font-size:10px;">${c.status}</span>
                </div>
                <div style="font-size:13px; margin-bottom:4px;">${c.text.substring(0, 60)}${c.text.length > 60 ? '...' : ''}</div>
                <div style="font-size:11px; color:#666;">
                    <strong>Location:</strong> ${c.location || 'Unknown'}<br>
                    <strong>Priority:</strong> ${c.urgency}
                </div>
            </div>
        `);
        workerMarkersGroup.addLayer(marker);
    });
        
    setTimeout(() => {
        workerMap.invalidateSize();
        if (bounds.length > 0) {
            workerMap.fitBounds(bounds, { padding: [20, 20], maxZoom: 14 });
        }
    }, 300);
}

document.addEventListener('change', (e) => {

    
    if (e.target.id === 'worker-map-filter') {
        initWorkerMap();
    }
    
    if (e.target.id === 'analytics-timeframe') {
        if (typeof renderAdvancedAnalytics === 'function') renderAdvancedAnalytics();
    }
    
    // Admin Worker Assignment
    if (e.target.classList.contains('worker-assign-dropdown')) {
        const id = e.target.dataset.id;
        const worker = e.target.value;
        const c = complaints.find(x => x.id === id);
        if (c) {
            c.workerAssigned = worker;
            if (worker && c.status === 'Pending') c.status = 'Assigned';
            saveComplaints();
            showToast('Worker assigned successfully', 'success');
            renderAdminComplaints();
        }
    }
});

document.addEventListener('click', (e) => {
    // Worker Photo Upload Submit
    if (e.target.classList.contains('worker-after-submit-btn')) {
        const id = e.target.dataset.id;
        const fileInput = document.getElementById(`worker-after-file-${id}`);
        const file = fileInput ? fileInput.files[0] : null;
        if (file) {
            const c = complaints.find(x => x.id === id);
            if (c) {
                const loader = document.getElementById('loader');
                if(loader) {
                    document.getElementById('loader-title').textContent = 'Uploading Photo...';
                    document.getElementById('loader-subtext').textContent = 'Compressing and adding timestamp.';
                    loader.classList.remove('hidden');
                }

                const workerName = currentUser && currentUser.profile ? currentUser.profile.name : 'Worker';

                compressAndWatermarkImage(file, workerName).then(b64 => {
                    c.adminPhoto = b64;
                    c.status = 'Resolved';
                    c.resolvedAt = new Date().toISOString();
                    c.completionPercent = 100;
                    c.workerMessage = 'Repair proof photo uploaded.';
                    c.workerMessageRead = false;
                    
                    if (!c.rewardGiven && !c.completionCoinsAwarded && c.workerAssigned) {
                        c.rewardGiven = true;
                        c.completionCoinsAwarded = true;
                        if(typeof window.adjustWorkerCoins === 'function') {
                            window.adjustWorkerCoins(c.workerAssigned, 10000, `Completed Complaint #${c.id}`, c.id);
                        }
                    }

                    saveComplaints();
                    showToast('Repair proof uploaded and task resolved!', 'success');
                    if (typeof renderWorkerTasks === 'function') renderWorkerTasks();
                }).catch(err => {
                    console.error(err);
                    showToast('Failed to upload image', 'error');
                }).finally(() => {
                    if(loader) loader.classList.add('hidden');
                });
            }
        }
    }
    
    // Star Rating
    if (e.target.name && e.target.name.startsWith('rating_')) {
        const id = e.target.closest('.star-rating').dataset.id;
        const rating = parseInt(e.target.value);
        const c = complaints.find(x => x.id === id);
        if (c) {
            c.rating = rating;
            saveComplaints();
            showToast('Thank you for your rating!', 'success');
            renderUserComplaints();
        }
    }
});

document.addEventListener('click', (e) => {
    // Fullscreen Image Modal Logic
    if (e.target.tagName === 'IMG' && e.target.closest('.repair-photo-box')) {
        const modal = document.getElementById('fullscreen-image-modal');
        const view = document.getElementById('fullscreen-image-view');
        if (modal && view) {
            view.src = e.target.src;
            view.style.transform = 'scale(1)'; // reset zoom
            modal.classList.remove('hidden');
        }
    }
    
    if (e.target.closest('#close-fullscreen-image')) {
        const modal = document.getElementById('fullscreen-image-modal');
        if (modal) modal.classList.add('hidden');
    }
    
    if (e.target.closest('#btn-zoom-in')) {
        const view = document.getElementById('fullscreen-image-view');
        if (view) {
            let scale = parseFloat(view.style.transform.replace('scale(', '').replace(')', '')) || 1;
            if (scale < 3) view.style.transform = `scale(${scale + 0.5})`;
        }
    }
    
    if (e.target.closest('#btn-zoom-out')) {
        const view = document.getElementById('fullscreen-image-view');
        if (view) {
            let scale = parseFloat(view.style.transform.replace('scale(', '').replace(')', '')) || 1;
            if (scale > 0.5) view.style.transform = `scale(${scale - 0.5})`;
        }
    }

    // Mini Map Modal
    const locBtn = e.target.closest('.view-loc-btn');
    if (locBtn) {
        const id = locBtn.dataset.id;
        const lat = parseFloat(locBtn.dataset.lat);
        const lng = parseFloat(locBtn.dataset.lng);
        const c = complaints.find(x => x.id === id);
        
        if (!isNaN(lat) && !isNaN(lng)) {
            document.getElementById('mini-map-modal').classList.remove('hidden');
            
            // Create map if it doesn't exist
            if (!window.miniMap) {
                const indiaBounds = L.latLngBounds([6.75, 68.1], [35.5, 97.4]);
                window.miniMap = L.map('mini-map-container', {
                    maxBounds: indiaBounds,
                    maxBoundsViscosity: 1.0,
                    minZoom: 4
                }).setView([lat, lng], 15);
                
                L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
                    attribution: '© OpenStreetMap contributors'
                }).addTo(window.miniMap);
            }
            
            // Wait a bit to ensure the modal is visible before invalidating size
            setTimeout(() => {
                window.miniMap.invalidateSize();
                window.miniMap.setView([lat, lng], 15);
                
                // Remove old marker
                if (window.miniMapMarker) {
                    window.miniMap.removeLayer(window.miniMapMarker);
                }
                
                // Create custom colored marker
                let markerColor = '#9ca3af'; // Default gray
                if (c && c.department && deptColors[c.department]) {
                    markerColor = deptColors[c.department];
                }
                
                const customIcon = L.divIcon({
                    className: 'custom-div-icon',
                    html: `<div style="background-color: ${markerColor}; width: 14px; height: 14px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 4px rgba(0,0,0,0.5);"></div>`,
                    iconSize: [18, 18],
                    iconAnchor: [9, 9]
                });
                
                window.miniMapMarker = L.marker([lat, lng], {icon: customIcon}).addTo(window.miniMap);
                
                // Add popup if complaint data exists
                if (c) {
                    const statusClass = c.status === 'Resolved' ? 'resolved' : (c.status === 'Rejected' ? 'rejected' : 'pending');
                    const imgHtml = c.userPhoto ? `<img src="${c.userPhoto}" style="width:100%; height:80px; object-fit:cover; border-radius:4px; margin-bottom:8px;">` : '';
                    const popupContent = `
                        <div style="min-width: 150px; text-align:center;">
                            ${imgHtml}
                            <strong style="display:block; font-size:0.9rem;">${c.id}</strong>
                            <span style="display:block; font-size:0.8rem; margin: 4px 0;">${c.department}</span>
                            <span class="badge ${statusClass}" style="font-size:0.7rem; padding: 2px 6px;">${c.status}</span>
                            <div style="font-size:0.7rem; margin-top:6px; color:#888;">${new Date(c.timestamp).toLocaleDateString()}</div>
                        </div>
                    `;
                    window.miniMapMarker.bindPopup(popupContent).openPopup();
                }
            }, 100);
        }
    }
    
    if (e.target.closest('#close-mini-map')) {
        document.getElementById('mini-map-modal').classList.add('hidden');
    }

    // PDF Export
    const pdfBtn = e.target.closest('.download-pdf-btn');
    if (pdfBtn && typeof html2pdf !== 'undefined') {
        const id = pdfBtn.dataset.id;
        const c = complaints.find(x => x.id === id);
        if (c) {
            // Find worker details
            let wDetails = null;
            if (typeof aura_users !== 'undefined' && aura_users[c.workerAssigned]) {
                wDetails = aura_users[c.workerAssigned];
            } else if (c.workerDetails) {
                wDetails = c.workerDetails;
            }

            // Create a temporary container for the PDF content
            const element = document.createElement('div');
            
            // Generate timeline HTML for PDF
            const timelineSteps = [
                { status: 'Submitted', date: c.timestamp, icon: 'check_circle' },
                { status: 'Assigned', date: c.assignedAt || c.timestamp, icon: 'assignment' },
                { status: 'In Progress', date: c.inProgressAt || c.assignedAt || c.timestamp, icon: 'engineering' },
                { status: 'Resolved', date: c.resolvedAt, icon: 'done_all' }
            ];

            const timelineHtml = `
                <div style="margin-top: 20px; display: flex; justify-content: space-between; position: relative; padding: 0 20px;">
                    <div style="position: absolute; top: 15px; left: 40px; right: 40px; height: 2px; background: #e2e8f0; z-index: 1;"></div>
                    ${timelineSteps.map(step => {
                        const isReached = c.status === step.status || (step.status === 'Submitted') || 
                                          (step.status === 'Assigned' && ['Assigned', 'In Progress', 'Resolved'].includes(c.status)) ||
                                          (step.status === 'In Progress' && ['In Progress', 'Resolved'].includes(c.status));
                        const color = isReached ? '#8b5cf6' : '#cbd5e1';
                        return `
                            <div style="text-align: center; z-index: 2; width: 80px;">
                                <div style="width: 30px; height: 30px; border-radius: 50%; background: ${isReached ? '#8b5cf6' : '#fff'}; border: 2px solid ${color}; color: ${isReached ? '#fff' : '#cbd5e1'}; display: flex; align-items: center; justify-content: center; margin: 0 auto 8px auto; font-size: 14px;">
                                    ${isReached ? '✓' : '○'}
                                </div>
                                <div style="font-size: 10px; font-weight: 700; color: ${isReached ? '#1e293b' : '#94a3b8'}; text-transform: uppercase;">${step.status}</div>
                                <div style="font-size: 9px; color: #94a3b8; margin-top: 2px;">${step.date && isReached ? new Date(step.date).toLocaleDateString() : '---'}</div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;

            element.innerHTML = `
                <div style="padding: 40px; font-family: 'Outfit', sans-serif; color: #1e293b; background: #fff; line-height: 1.5;">
                    <!-- Header -->
                    <div style="border-bottom: 3px solid #8b5cf6; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: center;">
                        <div>
                            <h1 style="color: #8b5cf6; margin: 0; font-size: 28px; font-weight: 700;">GRIEVANCE REPORT</h1>
                            <p style="color: #64748b; margin: 4px 0 0 0; font-size: 14px; text-transform: uppercase; letter-spacing: 1px;">Official Documentation</p>
                        </div>
                        <div style="text-align: right;">
                            <div style="font-weight: 700; font-size: 20px; color: #1e293b;"># ${c.id}</div>
                            <div style="color: #64748b; font-size: 14px;">Report Date: ${new Date().toLocaleDateString()}</div>
                        </div>
                    </div>

                    <!-- Summary Grid -->
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 32px;">
                        <div style="background: #f8fafc; padding: 24px; border-radius: 12px; border: 1px solid #e2e8f0;">
                            <h3 style="color: #8b5cf6; margin: 0 0 16px 0; font-size: 16px; font-weight: 600; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Citizen Details</h3>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Name:</strong> ${c.profile?.name || c.user || 'N/A'}</p>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Phone:</strong> ${c.profile?.phone || 'N/A'}</p>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Email:</strong> ${c.profile?.email || 'N/A'}</p>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Address:</strong> ${c.profile?.address || 'N/A'}</p>
                        </div>
                        <div style="background: #f8fafc; padding: 24px; border-radius: 12px; border: 1px solid #e2e8f0;">
                            <h3 style="color: #8b5cf6; margin: 0 0 16px 0; font-size: 16px; font-weight: 600; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Complaint Details</h3>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Department:</strong> ${c.department || 'N/A'}</p>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Urgency:</strong> ${c.urgency || 'N/A'}</p>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Status:</strong> ${c.status || 'N/A'}</p>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Incident Date:</strong> ${new Date(c.timestamp).toLocaleString()}</p>
                            ${c.resolvedAt ? `<p style="margin: 8px 0; font-size: 14px; color: #059669;"><strong>Resolved At:</strong> ${new Date(c.resolvedAt).toLocaleString()}</p>` : ''}
                        </div>
                    </div>

                    <!-- Track Status Timeline -->
                    <div style="margin-bottom: 32px; background: #fff; padding: 24px; border-radius: 12px; border: 1px solid #e2e8f0;">
                        <h3 style="color: #8b5cf6; margin: 0 0 12px 0; font-size: 16px; font-weight: 600; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Resolution Timeline</h3>
                        ${timelineHtml}
                    </div>

                    <!-- Description -->
                    <div style="margin-bottom: 32px; background: #fff; padding: 24px; border-radius: 12px; border: 1px solid #e2e8f0;">
                        <h3 style="color: #8b5cf6; margin: 0 0 12px 0; font-size: 16px; font-weight: 600; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Issue Description</h3>
                        <p style="margin: 8px 0; font-size: 15px; color: #334155; white-space: pre-wrap;">${c.text || 'No description provided.'}</p>
                        <p style="margin: 16px 0 0 0; font-size: 14px; color: #64748b;"><strong>Location:</strong> ${c.location || 'N/A'}</p>
                    </div>

                    <!-- Assignment & Handling -->
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 32px;">
                         <div style="background: #f8fafc; padding: 24px; border-radius: 12px; border: 1px solid #e2e8f0;">
                            <h3 style="color: #8b5cf6; margin: 0 0 16px 0; font-size: 16px; font-weight: 600; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Assigned Worker</h3>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Name:</strong> ${wDetails?.name || 'Not Assigned'}</p>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Contact:</strong> ${wDetails?.mobile || wDetails?.phone || 'N/A'}</p>
                        </div>
                        <div style="background: #f8fafc; padding: 24px; border-radius: 12px; border: 1px solid #e2e8f0;">
                            <h3 style="color: #8b5cf6; margin: 0 0 16px 0; font-size: 16px; font-weight: 600; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Admin Handling</h3>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Name:</strong> ${currentUser?.name || 'N/A'}</p>
                            <p style="margin: 8px 0; font-size: 14px;"><strong>Department:</strong> ${currentUser?.department || 'N/A'}</p>
                        </div>
                    </div>

                    <div class="html2pdf__page-break"></div>

                    <!-- Photographic Evidence -->
                    <div style="padding-top: 20px;">
                        <h2 style="color: #8b5cf6; margin: 0 0 24px 0; font-size: 20px; font-weight: 700; text-align: center; text-transform: uppercase;">Photographic Evidence</h2>
                        
                        <div style="display: flex; gap: 24px; flex-direction: column;">
                            <div style="flex: 1; background: #f8fafc; padding: 16px; border-radius: 12px; border: 1px solid #e2e8f0; text-align: center;">
                                <div style="font-weight: 600; margin-bottom: 12px; color: #64748b; font-size: 14px; text-transform: uppercase;">Before Repair (User Submission)</div>
                                ${c.userPhoto ? `<img src="${c.userPhoto}" style="width: 100%; max-height: 400px; object-fit: contain; border-radius: 8px; border: 1px solid #cbd5e1;">` : '<div style="padding: 60px; background: #f1f5f9; border-radius: 8px; color: #94a3b8; font-style: italic;">No image provided by citizen</div>'}
                            </div>
                            
                            <div style="flex: 1; background: #f8fafc; padding: 16px; border-radius: 12px; border: 1px solid #e2e8f0; text-align: center;">
                                <div style="font-weight: 600; margin-bottom: 12px; color: #059669; font-size: 14px; text-transform: uppercase;">After Repair (Worker Verification)</div>
                                ${(c.adminPhotos && c.adminPhotos.length > 0) ? c.adminPhotos.map(p => `<img src="${p}" style="width: 100%; max-height: 400px; object-fit: contain; border-radius: 8px; border: 1px solid #cbd5e1; margin-bottom: 16px;">`).join('') : (c.adminPhoto ? `<img src="${c.adminPhoto}" style="width: 100%; max-height: 400px; object-fit: contain; border-radius: 8px; border: 1px solid #cbd5e1;">` : '<div style="padding: 60px; background: #f1f5f9; border-radius: 8px; color: #94a3b8; font-style: italic;">Repair verification image pending</div>')}
                            </div>
                        </div>
                    </div>

                    <!-- Footer -->
                    <div style="margin-top: 60px; text-align: center; color: #94a3b8; font-size: 12px; border-top: 1px solid #e2e8f0; padding-top: 20px;">
                        <p style="margin: 4px 0;">This is a computer-generated document from the Government Grievance Management System.</p>
                        <p style="margin: 4px 0;">Generated on: ${new Date().toLocaleString()}</p>
                    </div>
                </div>
            `;

            const opt = {
                margin: [0, 0],
                filename: `Grievance_Report_${id}.pdf`,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true, letterRendering: true },
                jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
                pagebreak: { mode: ['css', 'legacy'] }
            };

            showToast('Generating Detailed PDF Report...', 'info');
            
            // Wait for all images to decode before generating PDF
            const imgs = Array.from(element.querySelectorAll('img'));
            Promise.all(imgs.map(img => new Promise(resolve => {
                if (img.complete) return resolve();
                img.onload = resolve;
                img.onerror = resolve;
            }))).then(() => {
                html2pdf().set(opt).from(element).save().then(() => {
                    showToast('Professional Report Downloaded!', 'success');
                });
            });
        }
    }
});

function generateReceiptPDF(id) {
    if (typeof html2pdf === 'undefined' || typeof QRCode === 'undefined') {
        showToast('Required libraries not loaded.', 'error');
        return;
    }
    
    const c = complaints.find(x => x.id === id);
    if (!c) return;
    
    // Create container
    const element = document.createElement('div');
    element.style.padding = '40px';
    element.style.fontFamily = "'Outfit', sans-serif";
    element.style.color = '#1e293b';
    element.style.background = '#fff';
    element.style.lineHeight = '1.5';
    
    element.innerHTML = `
        <div style="border-bottom: 3px solid #10b981; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: center;">
            <div>
                <h1 style="color: #10b981; margin: 0; font-size: 28px; font-weight: 700;">ACKNOWLEDGEMENT RECEIPT</h1>
                <p style="color: #64748b; margin: 4px 0 0 0; font-size: 14px; text-transform: uppercase; letter-spacing: 1px;">Government Grievance Management System</p>
            </div>
            <div style="text-align: right;">
                <div style="font-weight: 700; font-size: 20px; color: #1e293b;"># ${c.id}</div>
                <div style="color: #64748b; font-size: 14px;">Date: ${new Date().toLocaleDateString()}</div>
            </div>
        </div>
        
        <div style="display: flex; gap: 24px;">
            <div style="flex: 1;">
                <h3 style="color: #10b981; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Citizen Details</h3>
                <p><strong>Name:</strong> ${c.profile?.name || c.user || 'N/A'}</p>
                <p><strong>Phone:</strong> ${c.profile?.phone || 'N/A'}</p>
                <p><strong>Email:</strong> ${c.profile?.email || 'N/A'}</p>
                
                <h3 style="color: #10b981; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-top: 24px;">Complaint Details</h3>
                <p><strong>Department:</strong> ${c.department}</p>
                <p><strong>Location:</strong> ${c.location}</p>
                <p><strong>Submitted At:</strong> ${new Date(c.timestamp).toLocaleString()}</p>
            </div>
            <div style="width: 150px; display: flex; flex-direction: column; align-items: center; justify-content: flex-start;">
                <div id="qrcode-container" style="padding: 10px; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; margin-bottom: 10px;"></div>
                <div style="font-size: 12px; color: #64748b; text-align: center;">Scan to Track</div>
            </div>
        </div>
        
        <div style="margin-top: 40px; padding: 20px; background: #f8fafc; border-radius: 8px; border: 1px dashed #cbd5e1; text-align: center;">
            <h4 style="margin: 0 0 10px 0; color: #334155;">Keep this receipt for future reference.</h4>
            <p style="margin: 0; font-size: 14px; color: #64748b;">You can track the status of your complaint using the ID or scanning the QR code.</p>
        </div>
    `;
    
    // Generate QR Code
    // We append the element to body hidden so QR code can render properly
    element.style.position = 'absolute';
    element.style.left = '-9999px';
    document.body.appendChild(element);
    
    const qrContainer = element.querySelector('#qrcode-container');
    new QRCode(qrContainer, {
        text: window.location.origin + window.location.pathname + "?track=" + c.id,
        width: 128,
        height: 128,
        colorDark : "#000000",
        colorLight : "#ffffff",
        correctLevel : QRCode.CorrectLevel.M
    });
    
    setTimeout(() => {
        const opt = {
            margin: [0.5, 0.5],
            filename: `Receipt_${c.id}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true },
            jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' }
        };
        
        showToast('Generating Receipt PDF...', 'info');
        html2pdf().set(opt).from(element).save().then(() => {
            document.body.removeChild(element);
        });
    }, 500); // Give QR code time to render
}

// Boot
init();

window.openFullscreenImage = (src) => {
    const modal = document.getElementById('fullscreen-image-modal');
    const view = document.getElementById('fullscreen-image-view');
    if (modal && view) {
        view.src = src;
        view.style.transform = 'scale(1)';
        modal.classList.remove('hidden');
    }
};


// Global delegated click handler for rating submits, comments, and penalties
document.addEventListener('click', (e) => {
    // Read Aloud click
    const readBtn = e.target.closest('.read-aloud-btn');
    if (readBtn) {
        const id = readBtn.dataset.id;
        const c = complaints.find(comp => comp.id === id);
        if (c && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const textToRead = `Complaint ID ${c.id}. Status: ${c.status}. Department: ${c.department || 'Not Assigned'}. Priority: ${c.urgency}. Description: ${c.text || c.issue || 'None'}`;
            const msg = new SpeechSynthesisUtterance(textToRead);
            const langSelect = document.getElementById('lang-select');
            msg.lang = langSelect ? langSelect.value : 'en-US';
            window.speechSynthesis.speak(msg);
            showToast('Reading aloud...', 'info');
        }
    }

    // 1. Submit review & rating click
    const reviewBtn = e.target.closest('.submit-review-btn');
    if (reviewBtn) {
        const id = reviewBtn.dataset.id;
        const complaint = complaints.find(c => c.id === id);
        if (!complaint) return;
        
        // Find checked rating
        const ratingInput = document.querySelector(`input[name="rating_${id}"]:checked`);
        if (!ratingInput) {
            showToast('Please select a star rating first.', 'error');
            return;
        }
        
        const newRating = parseInt(ratingInput.value);
        const oldRating = complaint.rating || 0;
        const reviewText = document.getElementById(`comment-${id}`).value.trim();
        
        complaint.rating = newRating;
        complaint.reviewComment = reviewText;
        
        // Dynamic coin adjustment for ratings: difference * 1000
        if (complaint.workerAssigned) {
            const diff = (newRating - oldRating) * 1000;
            if (diff !== 0) {
                window.adjustWorkerCoins(complaint.workerAssigned, diff, `Citizen Rating updated to ${newRating} stars`, complaint.id);
            }
        }
        
        saveComplaints();
        showToast('Thank you! Your rating and review comment have been submitted.', 'success');
        refreshActiveViews();
        return;
    }

    // 2. Citizen delay penalty click
    const penaltyBtn = e.target.closest('.apply-penalty-btn');
    if (penaltyBtn) {
        const id = penaltyBtn.dataset.id;
        const complaint = complaints.find(c => c.id === id);
        if (!complaint) return;
        
        if (complaint.penaltyApplied) {
            showToast('Worker has already been penalized for this complaint.', 'warning');
            return;
        }
        
        if (confirm('Are you sure you want to report this delay and penalize the worker by 2,000 coins?')) {
            if (complaint.workerAssigned) {
                window.adjustWorkerCoins(complaint.workerAssigned, -2000, `Citizen reported resolution delay`, complaint.id);
            }
            complaint.penaltyApplied = true;
            saveComplaints();
            showToast('Worker penalized by 2,000 coins for delay.', 'warning');
            refreshActiveViews();
        }
        return;
    }

    // Mark query resolved
    const markBtn = e.target.closest('.mark-query-resolved-btn');
    if (markBtn) {
        e.preventDefault();
        e.stopPropagation();
        const id = markBtn.dataset.id;
        const q = contacts.find(c => String(c.id) === String(id));
        if (q) {
            q.resolved = true;
            q.status = 'Resolved';
            saveContacts();
            showToast('Query marked as resolved.', 'success');
            if (typeof renderAdminQueries === 'function') renderAdminQueries();
        }
    }

    // Delete query
    const delQueryBtn = e.target.closest('.delete-query-btn');
    if (delQueryBtn) {
        e.preventDefault();
        e.stopPropagation();
        if (confirm('Delete this query?')) {
            const id = delQueryBtn.dataset.id;
            contacts = contacts.filter(c => String(c.id) !== String(id));
            saveContacts();
            showToast('Query deleted.', 'success');
            if (typeof renderAdminQueries === 'function') renderAdminQueries();
        }
    }

    // Chat with query user
    const chatBtn = e.target.closest('.chat-query-btn');
    if (chatBtn) {
        e.preventDefault();
        e.stopPropagation();
        const id = chatBtn.dataset.id;
        openQueryChatModal(id);
    }
});



