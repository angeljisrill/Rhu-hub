import { Router } from 'express';
import {
  createAppointment,
  getAppointmentsByUser,
  getAllAppointments,
  getAppointmentById,
  updateAppointment
} from '../db.js';
import { createNotification } from '../db.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';

const router = Router();

// POST /api/appointments — Create (patient)
router.post('/', authenticateToken, (req, res) => {
  try {
    const { fullname, birthdate, gender, contact, address, date, time, concern } = req.body;

    if (!fullname || !birthdate || !gender || !contact || !address || !date || !time || !concern) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    const appointment = createAppointment({
      user_id: req.user.id,
      fullname,
      birthdate,
      gender,
      contact,
      address,
      date,
      time,
      concern
    });

    res.status(201).json(appointment);
  } catch (err) {
    console.error('Create appointment error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/appointments — List (patient: own, admin: all)
router.get('/', authenticateToken, (req, res) => {
  try {
    let appointments;
    if (req.user.role === 'admin') {
      appointments = getAllAppointments();
    } else {
      appointments = getAppointmentsByUser(req.user.id);
    }
    // Sort by created_at descending
    appointments.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    res.json(appointments);
  } catch (err) {
    console.error('Get appointments error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /api/appointments/:id — Update status/feedback (admin)
router.patch('/:id', authenticateToken, requireRole('admin'), (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const appointment = getAppointmentById(id);

    if (!appointment) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    const { status, admin_feedback, updated_time, updated_date } = req.body;
    const updates = {};

    if (status) updates.status = status;
    if (admin_feedback !== undefined) updates.admin_feedback = admin_feedback;
    if (updated_time) updates.updated_time = updated_time;
    if (updated_date) updates.updated_date = updated_date;

    const updated = updateAppointment(id, updates);

    // Create notification for patient
    let message = '';
    if (status === 'approved') {
      const displayDate = updated_date || appointment.date;
      const displayTime = updated_time || appointment.time;
      message = `Your appointment for ${appointment.concern} has been approved. Scheduled for ${displayDate} at ${displayTime}.`;
    } else if (status === 'disapproved') {
      message = `Your appointment for ${appointment.concern} on ${appointment.date} was disapproved.`;
    }

    if (admin_feedback) {
      message += message ? ` Admin note: ${admin_feedback}` : `Admin note regarding your ${appointment.concern} appointment: ${admin_feedback}`;
    }

    // Handle rescheduling notification
    const isRescheduled = (updated_time && updated_time !== appointment.time) || (updated_date && updated_date !== appointment.date);
    if (isRescheduled && status !== 'approved') {
      const displayDate = updated_date || appointment.date;
      const displayTime = updated_time || appointment.time;
      message += message ? ` Rescheduled to ${displayDate} at ${displayTime}.` : `Your ${appointment.concern} appointment has been rescheduled to ${displayDate} at ${displayTime}.`;
    }

    if (message) {
      createNotification({
        user_id: appointment.user_id,
        appointment_id: id,
        message
      });
    }

    res.json(updated);
  } catch (err) {
    console.error('Update appointment error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
