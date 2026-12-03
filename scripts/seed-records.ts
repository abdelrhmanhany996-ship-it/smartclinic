// Idempotent demo medical records + demo nurse (run after seed when SEED_DEMO=1).
import './env';
import { col, find, findOne, insert, newId, searchTokens, update } from '../lib/db';
import { hash } from '../lib/auth';
import { clinicNow } from '../lib/time';
(async () => {
  const clinic = await findOne('clinics', { slug: 'nile-care' });
  if (clinic) {
    if (!(await findOne('users', { email: 'nurse@nilecare.demo' }))) await insert('users', { clinic_id: clinic.id, role: 'nurse', email: 'nurse@nilecare.demo', password_hash: hash('Demo@123'), name: 'Nada Ibrahim', active: true, token_version: 0 });
    const today = clinicNow('Africa/Cairo').date;
    const waiting = (await find('appointments', { clinic_id: clinic.id, appt_date: today })).filter((a) => ['booked', 'checked_in'].includes(a.status) && !a.vitals).sort((a, b) => a.appt_time.localeCompare(b.appt_time)).slice(0, 3);
    const demo = [
      { sys: 152, dia: 96, pulse: 88, temp: 36.8, spo2: 97, w: 82, h: 176, g: 142, c: 'Headache and dizziness since this morning' },
      { sys: 118, dia: 76, pulse: 104, temp: 38.4, spo2: 95, w: 64, h: 163, g: 96, c: 'Fever and sore throat for 2 days' },
      { sys: 122, dia: 80, pulse: 72, temp: 36.6, spo2: 98, w: 70, h: 170, g: 101, c: 'Routine follow-up' },
    ];
    for (let i = 0; i < waiting.length; i++) {
      const d = demo[i]; const id = newId(); const at = new Date().toISOString();
      const row = { clinic_id: clinic.id, appointment_id: waiting[i].id, patient_id: waiting[i].patient_id, recorded_by: null, bp_sys: d.sys, bp_dia: d.dia, pulse: d.pulse, temp_c: d.temp, spo2: d.spo2, resp_rate: null, weight_kg: d.w, height_cm: d.h, glucose: d.g, complaint: d.c, notes: null };
      await insert('vitals', row, id);
      await update('appointments', waiting[i].id, { vitals: { id, appointmentId: waiting[i].id, bpSys: d.sys, bpDia: d.dia, pulse: d.pulse, tempC: d.temp, spo2: d.spo2, respRate: null, weightKg: d.w, heightCm: d.h, glucose: d.g, complaint: d.c, notes: null, createdAt: at, by: null } });
    }
  }
  const p = clinic ? await findOne('patients', { clinic_id: clinic.id, full_name: 'Ahmed Hassan' }) : null;
  if (!p) { console.log('seed-records: demo patient not found, skipping'); process.exit(0); }
  if (await findOne('prescriptions', { patient_id: p.id })) { console.log('seed-records: already present'); process.exit(0); }
  const doc = await findOne('doctors', { clinic_id: p.clinic_id, code: 'A' });
  await update('patients', p.id, { birth_date: '1988-04-12', gender: 'male', allergies: 'Penicillin', chronic_conditions: 'Type 2 diabetes', blood_type: 'O+', has_allergies: true, search: searchTokens(p.full_name, p.phone, '20') });
  for (const a of await find('appointments', { patient_id: p.id })) await col('appointments').doc(a.id).update({ p_allergies: 'Penicillin', p_chronic: 'Type 2 diabetes' });
  const ago = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
  const fu = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10);
  await insert('prescriptions', { clinic_id: p.clinic_id, patient_id: p.id, doctor_id: doc.id, appointment_id: null, diagnosis: 'Acute sinusitis', items: [{ name: 'Augmentin 1g', dose: '1 tablet', frequency: 'Twice daily', duration: '7 days', notes: 'After meals' }, { name: 'Otrivin nasal spray', dose: '2 puffs', frequency: 'Three times daily', duration: '5 days', notes: '' }], orders: [],
    advice: 'Drink plenty of fluids. Avoid cold drinks. Return if fever persists beyond 3 days.', follow_up_date: fu, sent_at: ago(2), created_at: ago(2), printed_at: null });
  await insert('prescriptions', { clinic_id: p.clinic_id, patient_id: p.id, doctor_id: doc.id, appointment_id: null, diagnosis: 'Type 2 diabetes — routine review', items: [{ name: 'Metformin 500mg', dose: '1 tablet', frequency: 'Twice daily', duration: '30 days', notes: 'With meals' }], orders: [],
    advice: 'Fasting blood sugar and HbA1c before the next visit.', follow_up_date: null, sent_at: ago(40), created_at: ago(40), printed_at: null });
  console.log('seed-records: demo prescriptions added'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
