import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import ApiClient from './apiClient.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import { validationResult } from 'express-validator';
import { equipmentRules } from './validation/equipment.js';
import axios from 'axios';
import { name } from 'ejs';

dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["*", "data:", "blob:"],
      scriptSrc: ["*", "'unsafe-inline'", "'unsafe-eval'", "data:", "blob:"],
      styleSrc:  ["*", "'unsafe-inline'", "data:", "blob:"],
      imgSrc:    ["*", "data:", "blob:"],
      fontSrc:   ["*", "data:", "blob:"],
      connectSrc:["*", "data:", "blob:"],
      frameSrc:  ["*"],
      objectSrc: ["*"],
      baseUri:   ["*"],
      formAction:["*"]
    }
  }
}));
app.use(morgan('dev'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'dev',
    resave: false,
    saveUninitialized: false,
  })
);

// Make user available in all views
app.use((req, res, next) => {
  res.locals.user = req.session?.user || null;
  next();
});

// Create API client for each request
app.use((req, res, next) => {
  const baseUrl = process.env.API_BASE_URL || 'http://localhost:8080';
  req.api = new ApiClient({
    baseUrl,
    token: req.session.token,
  });
  next();
});

// =======================
// LOGIN & LOGOUT
// =======================
app.get('/', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  const role = req.session.user.role;
  return res.redirect(role === 'S' ? '/dashboard/student' : '/dashboard/admin');
});

app.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/');
  res.render('login', { error: null });
});

app.post('/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const { token, user } = await req.api.login(email, password);
    req.session.token = token;
    req.session.user = user;
    res.redirect('/');
  } catch (err) {
    res.status(401).render('login', { error: 'Invalid credentials' });
  }
});

app.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

// =======================
// STUDENT DASHBOARD
// =======================
app.get('/dashboard/student', requireAuth, requireRole('S'), async (req, res) => {
  const { category, condition, availableOnly, q } = req.query;
  try {
    const equipment = await req.api.listEquipment({
      category,
      condition,
      availableOnly: availableOnly === '1',
      q,
    });
    res.render('dashboard_student', {
      equipment,
      filters: { category, condition, availableOnly, q },
      message: null,
    });
  } catch (e) {
    res.status(500).send('Error loading equipment');
  }
});

app.post('/order/place', requireAuth, requireRole('S'), async (req, res) => {
  const { equipmentId, startDate, dueDate } = req.body;
  try {
    await req.api.createOrder({
      equipmentId,
      startDate,
      dueDate,
      userId: req.session.user.id,
    });
    const equipment = await req.api.listEquipment({});
    res.render('dashboard_student', {
      equipment,
      filters: {},
      message: 'Request submitted successfully!',
    });
  } catch (e) {
    const equipment = await req.api.listEquipment({});
    res.status(400).render('dashboard_student', {
      equipment,
      filters: {},
      message: e.message || 'Could not submit request',
    });
  }
});

// =======================
// ADMIN / TEACHER DASHBOARD
// =======================
// Render page only; the table is populated by AJAX via /order/list
app.get('/dashboard/admin', requireAuth, requireRole('A', 'T'), (req, res) => {
  res.render('dashboard_admin');
});

app.post('/orders/:id/:action', requireAuth, requireRole('A', 'T'), async (req, res) => {
  const { id, action } = req.params;
  try {
    await req.api.approveOrder(id, action);
    // After update, just go back to the dashboard; client will refetch
    res.redirect('/dashboard/admin');
  } catch (e) {
    console.error('Approve/Reject failed:', e?.response?.data || e.message);
    res.redirect('/dashboard/admin');
  }
});

// ---- Proxy the Java API for the admin page’s AJAX table ----
app.get('/order/list', requireAuth, requireRole('A', 'T', 'S'), async (req, res) => {
  try {
    const orders = await req.api.listOrders();
    return res.json(orders); // always an array to the client
  } catch (e) {
    console.error('Proxy /order/list failed:', e?.response?.data || e.message);
    return res.status(500).json({ error: 'Failed to load orders' });
  }
});

// =======================
// EQUIPMENT MANAGEMENT (ADMIN)
// =======================
app.get('/equipment/manage', requireAuth, requireRole('A'), async (req, res) => {
  const equipment = await req.api.listEquipment({});
  res.render('equipment_manage', { equipment });
});

// ----- ADD NEW EQUIPMENT -----
app.get('/equipment/new', requireAuth, requireRole('A'), (req, res) => {
  res.render('equipment_form', {
    mode: 'create',
    equipment: { equipmentName: '', category: '', condition: 'GOOD', totalQuantity: 0 },
    errors: [],
  });
});

app.post('/equipment/new', requireAuth, requireRole('A'), async (req, res) => {
  try {
    await req.api.createEquipment({
      name: req.body.equipmentName,
      category: req.body.category,
      condition: req.body.condition,
      totalquantity: parseInt(req.body.totalQuantity, 10),
    });
    res.redirect('/equipment/manage');
  } catch (error) {
    console.error('Error adding equipment:', error.message);
    res.status(500).render('equipment_form', {
      mode: 'create',
      equipment: req.body,
      errors: [{ msg: 'Error adding equipment' }],
    });
  }
});

// ----- EDIT EXISTING EQUIPMENT -----
// --- Edit page (prefill form) ---
app.get('/equipment/edit/:id', async (req, res) => {
  const id = String(req.params.id);

  try {
    let raw = null;

    // 1) Try GET-by-id if your ApiClient has it / backend supports it
    if (typeof req.api.getEquipmentById === 'function') {
      try {
        raw = await req.api.getEquipmentById(id);
      } catch (e) {
        // swallow and fallback to list
        console.warn('GET-by-id failed; falling back to list:', e?.response?.status || e?.message);
      }
    }

    // 2) Fallback: fetch all and pick the one we need
    if (!raw && typeof req.api.listEquipment === 'function') {
      const list = await req.api.listEquipment();
      raw = Array.isArray(list)
        ? list.find(x =>
            String(x.equipmentId ?? x.equipmentid ?? x.id) === id
          )
        : null;
    }

    if (!raw) {
      return res.status(404).send('Error loading edit page.');
    }

    // 3) Normalize fields so your EJS form shows correct values
    const equipment = {
      equipmentId: raw.equipmentid ?? raw.equipmentid ?? raw.id,
      equipmentName: raw.name ?? raw.name ?? '',
      category: raw.category ?? '',
      condition: String(raw.condition ?? '').toUpperCase(), // GOOD/FAIR/POOR
      totalQuantity:
        raw.totalquantity ??
        raw.totalquantity ??
        0,
    };

    return res.render('equipment_form', {
      mode: 'edit',
      equipment,
      errors: [],
    });
  } catch (e) {
    console.error('Error loading equipment for edit:', e?.response?.data || e.message);
    return res.status(500).send('Error loading edit page.');
  }
});



app.post('/equipment/edit/:id', async (req, res) => {
  try {
    const id = req.params.id;
    await req.api.updateEquipment(id, {
      name: req.body.equipmentName?.trim(),
      category: req.body.category?.trim(),
      condition: String(req.body.condition || ''),
      totalquantity: Number.parseInt(req.body.totalQuantity, 10),
    });
    res.redirect('/equipment/manage');
  } catch (e) {
    console.error('Error updating equipment:', e?.response?.data || e.message);
    res.status(500).render('equipment_form', {
      mode: 'edit',
      equipment: { ...req.body, equipmentId: req.params.id },
      errors: [{ msg: 'Error updating equipment. Please review and try again.' }],
    });
  }
});


// ----- DELETE EQUIPMENT -----
app.post('/equipment/:id/delete', requireAuth, requireRole('A'), async (req, res) => {
  const id = req.params.id;
  console.log('🧾 Deleting equipment ID:', id);

  try {
    const apiBaseUrl = process.env.API_BASE_URL || 'http://localhost:8080';
    const url = `${apiBaseUrl}/equipment/delete?equipmentid=${id}`;
    const response = await axios.post(url);

    if (response.data.status === 'success') {
      console.log('✅ Equipment deleted successfully');
      res.redirect('/equipment/manage');
    } else {
      console.log('⚠️ Backend returned non-success:', response.data);
      res.redirect('/equipment/manage');
    }
  } catch (error) {
    console.error('❌ Error deleting equipment:', error.message);
    res.redirect('/equipment/manage');
  }
});




// =======================
// 404 HANDLER
// =======================
app.use((req, res) => res.status(404).send('Not Found'));

// =======================
// SERVER START
// =======================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Webapp running at http://localhost:${PORT}`));
