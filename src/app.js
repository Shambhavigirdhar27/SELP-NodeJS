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
import axios from 'axios'; // ✅ ESM import for axios

dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(helmet());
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
app.get('/dashboard/admin', requireAuth, requireRole('A', 'T'), async (req, res) => {
  try {
    const orders = await req.api.listOrders({});
    res.render('dashboard_admin', { orders });
  } catch (e) {
    res.status(500).render('dashboard_admin', { orders: [], error: e.message });
  }
});

app.post('/orders/:id/:action', requireAuth, requireRole('A', 'T'), async (req, res) => {
  const { id, action } = req.params;
  try {
    await req.api.approveOrder(id, action === 'approve');
    const orders = await req.api.listOrders({});
    res.render('dashboard_admin', { orders, message: 'Order updated!' });
  } catch (e) {
    const orders = await req.api.listOrders({});
    res.status(400).render('dashboard_admin', { orders, error: e.message });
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
      equipmentName: req.body.equipmentName,
      category: req.body.category,
      condition: req.body.condition,
      totalQuantity: parseInt(req.body.totalQuantity, 10),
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
app.get('/equipment/edit/:id', requireAuth, requireRole('A'), async (req, res) => {
  try {
    const equipmentId = req.params.id;
    const response = await req.api.axios.get(`${req.api.baseUrl}/equipment/get`, {
      params: { equipmentid: equipmentId },
    });
    const equipment = response.data;
    res.render('equipment_form', {
      mode: 'edit',
      equipment: {
        equipmentId: equipment.equipmentid,
        equipmentName: equipment.name,
        category: equipment.category,
        condition: equipment.condition,
        totalQuantity: equipment.totalquantity,
      },
      errors: [],
    });
  } catch (error) {
    console.error('Error loading equipment for edit:', error.message);
    res.status(500).send('Error loading edit page.');
  }
});

app.post('/equipment/edit/:id', requireAuth, requireRole('A'), async (req, res) => {
  try {
    const equipmentId = req.params.id;
    const form = new URLSearchParams();
    form.append('equipmentid', equipmentId);
    form.append('equipmentName', req.body.equipmentName);
    form.append('category', req.body.category);
    form.append('condition', req.body.condition);
    form.append('totalQuantity', req.body.totalQuantity);

    const response = await req.api.axios.post(`${req.api.baseUrl}/equipment/edit`, form);
    console.log('Edit Equipment Response:', response.data);
    res.redirect('/equipment/manage');
  } catch (error) {
    console.error('Error editing equipment:', error.message);
    res.status(500).render('equipment_form', {
      mode: 'edit',
      equipment: req.body,
      errors: [{ msg: 'Error editing equipment' }],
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
      return res.json({ success: true, message: response.data.message });
    } else {
      console.log('⚠️ Backend returned non-success:', response.data);
      return res.status(500).json({ success: false, message: response.data.message });
    }
  } catch (error) {
    console.error('❌ Error deleting equipment:', error.message);
    return res.status(500).json({ success: false, message: 'Error deleting equipment' });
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
