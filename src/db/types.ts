export type AppointmentStatus = 'planned' | 'in_progress' | 'done' | 'cancelled' | 'rescheduled';
export type PayStatus = 'not_due' | 'due' | 'paid';
export type VisitStatus = 'planned' | 'done' | 'skipped';
export type AppointmentMode = 'single' | 'multi';

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  note: string | null;
  created_at: number;
  updated_at: number;
}

export interface ServiceType {
  id: string;
  name: string;
  default_price_cents: number;
  default_duration_min: number | null;
  color: string | null;
  sort_order: number;
  active: number;
  created_at: number;
  updated_at: number;
}

export interface Appointment {
  id: string;
  customer_id: string;
  service_type_id: string | null;
  service_type_name: string;
  mode: AppointmentMode;
  start_at: number;
  end_at: number | null;
  plan_count: number;
  used_count: number;
  price_cents: number;
  status: AppointmentStatus;
  pay_status: PayStatus;
  paid_at: number | null;
  paid_cents: number | null;
  note: string | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface ServiceVisit {
  id: string;
  appointment_id: string;
  visit_seq: number;
  scheduled_at: number;
  actual_start: number | null;
  duration_min: number | null;
  status: VisitStatus;
  note: string | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface AppointmentDetail extends Appointment {
  customer_name: string;
  customer_phone: string | null;
  customer_address: string | null;
  visits: ServiceVisit[];
}

export interface CreateAppointmentInput {
  id?: string;
  customer_id: string;
  service_type_id?: string | null;
  service_type_name: string;
  mode: AppointmentMode;
  start_at: number;
  end_at?: number | null;
  plan_count: number;
  price_cents: number;
  note?: string | null;
}
