import React, { useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { Bus, MapPin, Navigation, Plus, Wrench } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { Modal, PageHeader, StatusLabel, btnPrimaryCls, btnSecondaryCls, inputCls } from '../components/UiPrimitives.tsx';
import type { BusVehicle } from '../types/erp.ts';

export const TransportModule: React.FC = () => {
  const { buses, students, createRecord, updateRecord, logAudit } = useErp();
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    busNumber: '',
    plateNumber: '',
    driverName: '',
    driverPhone: '',
    routeName: '',
    stopsText: 'Central Station, Elm Avenue, Oakridge Park, Academia Nova North',
    capacity: 40,
  });

  const handleAddBus = async (e: React.FormEvent) => {
    e.preventDefault();
    const stops = form.stopsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await createRecord('buses', {
      busNumber: form.busNumber.trim().toUpperCase(),
      plateNumber: form.plateNumber.trim().toUpperCase(),
      driverName: form.driverName.trim(),
      driverPhone: form.driverPhone.trim(),
      routeName: form.routeName.trim(),
      stops,
      currentStopIndex: 0,
      capacity: Math.round(Number(form.capacity) || 40),
      assignedStudents: 0,
      maintenanceStatus: 'Operational',
      lat: 47.6205,
      lng: -122.3493,
      updatedAt: serverTimestamp(),
    });
    await logAudit('BUS_REGISTERED', 'Transport', `Added ${form.busNumber} on route ${form.routeName}`);
    setModalOpen(false);
    setForm({ busNumber: '', plateNumber: '', driverName: '', driverPhone: '', routeName: '', stopsText: 'Central Station, Elm Avenue, Academia Nova North', capacity: 40 });
  };

  const handleAdvanceStop = async (bus: BusVehicle) => {
    const nextIdx = (bus.currentStopIndex + 1) % Math.max(1, bus.stops.length);
    const nextLat = Number((bus.lat + (Math.random() - 0.5) * 0.015).toFixed(4));
    const nextLng = Number((bus.lng + (Math.random() - 0.5) * 0.015).toFixed(4));
    await updateRecord('buses', bus.id, {
      currentStopIndex: nextIdx,
      lat: nextLat,
      lng: nextLng,
    });
    await createRecord('notifications', {
      title: `${bus.busNumber} Arriving at ${bus.stops[nextIdx]}`,
      message: `Live GPS update: ${bus.routeName} reached stop ${nextIdx + 1} (${bus.stops[nextIdx]}).`,
      category: 'Transport',
      channel: 'SMS',
      targetRole: 'Parent',
      read: false,
      createdAt: serverTimestamp(),
    });
  };

  const handleToggleMaintenance = async (bus: BusVehicle) => {
    const next: BusVehicle['maintenanceStatus'] =
      bus.maintenanceStatus === 'Operational'
        ? 'Service Due'
        : bus.maintenanceStatus === 'Service Due'
          ? 'In Maintenance'
          : 'Operational';
    await updateRecord('buses', bus.id, { maintenanceStatus: next });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transport Fleet & Live Route GPS Tracking"
        subtitle="Manage school buses, drivers, route stops, student bus allocation, maintenance status, and live GPS stop telemetry."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className={btnPrimaryCls}>
            <Plus className="w-3.5 h-3.5" />
            Register Bus & Route
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {buses.map((bus) => {
          const riders = students.filter((s) => s.busRouteId === bus.id);
          return (
            <div key={bus.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                    <Bus className="w-3.5 h-3.5" />
                    {bus.busNumber} · {bus.plateNumber}
                  </div>
                  <h3 className="text-base font-semibold mt-1">{bus.routeName}</h3>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Driver: {bus.driverName} · {bus.driverPhone}
                  </div>
                </div>
                <StatusLabel status={bus.maintenanceStatus} />
              </div>

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <MapPin className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                    GPS: {bus.lat.toFixed(4)}, {bus.lng.toFixed(4)}
                  </span>
                  <span className="tabular-nums text-slate-500">
                    {riders.length || bus.assignedStudents} / {bus.capacity} seats
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {bus.stops.map((stop, idx) => {
                    const active = idx === bus.currentStopIndex;
                    return (
                      <div
                        key={idx}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                          active
                            ? 'bg-blue-700 text-white'
                            : idx < bus.currentStopIndex
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {idx + 1}. {stop}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="text-xs text-slate-500">
                  Assigned Students: {riders.map((r) => r.fullName).join(', ') || `${bus.assignedStudents} students`}
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => handleToggleMaintenance(bus)} className={btnSecondaryCls}>
                    <Wrench className="w-3.5 h-3.5" />
                    Cycle Maintenance
                  </button>
                  <button type="button" onClick={() => handleAdvanceStop(bus)} className={btnPrimaryCls}>
                    <Navigation className="w-3.5 h-3.5" />
                    Advance Live Stop
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Register Bus & Route">
        <form onSubmit={handleAddBus} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Bus # (BUS-03)" value={form.busNumber} onChange={(e) => setForm({ ...form, busNumber: e.target.value })} className={inputCls} />
            <input required placeholder="License Plate" value={form.plateNumber} onChange={(e) => setForm({ ...form, plateNumber: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Driver Name" value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} className={inputCls} />
            <input required placeholder="Driver Phone" value={form.driverPhone} onChange={(e) => setForm({ ...form, driverPhone: e.target.value })} className={inputCls} />
          </div>
          <input required placeholder="Route Name" value={form.routeName} onChange={(e) => setForm({ ...form, routeName: e.target.value })} className={inputCls} />
          <input required placeholder="Stops (comma separated)" value={form.stopsText} onChange={(e) => setForm({ ...form, stopsText: e.target.value })} className={inputCls} />
          <input type="number" min={10} max={80} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className={inputCls} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Bus</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
