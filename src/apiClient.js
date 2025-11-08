// ✅ ApiClient.js — fully updated for your Java backend APIs
import axios from "axios";

export default class ApiClient {
  constructor({ baseUrl, token }) {
    this.client = axios.create({
      baseURL: baseUrl,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  }

  // ==============================
  // 🔐 AUTH APIs
  // ==============================
  async login(email, password) {
    try {
      const { data } = await this.client.post("/auth/login", {
        email,
        password,
      });
      return data;
    } catch (error) {
      console.error("Login failed:", error.message);
      throw error;
    }
  }

  // ==============================
  // ⚙️ EQUIPMENT APIs
  // ==============================
  async listEquipment(params = {}) {
    try {
      const { data } = await this.client.get("/equipment/list", { params });
      return data;
    } catch (error) {
      console.error("Error fetching equipment list:", error.message);
      throw error;
    }
  }

  async createEquipment(equipment) {
    try {
      const { data } = await this.client.post("/equipment/add", equipment);
      return data;
    } catch (error) {
      console.error("Error creating equipment:", error.message);
      throw error;
    }
  }

  async updateEquipment(id, equipment) {
    try {
      const { data } = await this.client.post(
        `/equipment/edit?equipmentid=${id}`,
        equipment
      );
      return data;
    } catch (error) {
      console.error("Error updating equipment:", error.message);
      throw error;
    }
  }

  async deleteEquipment(id) {
    try {
      const { data } = await this.client.post(
        `/equipment/delete?equipmentid=${id}`
      );
      return data;
    } catch (error) {
      console.error("Error deleting equipment:", error.message);
      throw error;
    }
  }

  async getEquipment(id) {
    try {
      const { data } = await this.client.get(`/equipment/${id}`);
      return data;
    } catch (error) {
      console.error("Error fetching equipment:", error.message);
      throw error;
    }
  }

  // ==============================
  // 📦 ORDER APIs
  // ==============================
  async listOrders(params = {}) {
    try {
      const { data } = await this.client.get("/order/list", { params });
      return data.orders || data; // handle array or wrapped object
    } catch (error) {
      console.error("Error fetching orders:", error.message);
      throw error;
    }
  }

  async createOrder(order) {
    try {
      const { data } = await this.client.post("/order/place", order);
      return data;
    } catch (error) {
      console.error("Error placing order:", error.message);
      throw error;
    }
  }

  async approveOrder(orderId, approved) {
    try {
      const status = approved ? "Approved" : "Rejected";
      const { data } = await this.client.post("/order/change/status", {
        orderid: orderId,
        status,
      });
      return data;
    } catch (error) {
      console.error("Error changing order status:", error.message);
      throw error;
    }
  }
}
