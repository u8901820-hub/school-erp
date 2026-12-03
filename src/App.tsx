/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { ErpProvider, useErp } from './context/ErpContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ErpLayout } from './components/ErpLayout.tsx';
import { SignInGate } from './components/SignInGate.tsx';
import type { ModuleKey } from './types/erp.ts';

import { OverviewModule } from './modules/OverviewModule.tsx';
import { SuperAdminModule } from './modules/SuperAdminModule.tsx';
import { AdmissionsModule } from './modules/AdmissionsModule.tsx';
import { StudentsModule } from './modules/StudentsModule.tsx';
import { TimetableModule } from './modules/TimetableModule.tsx';
import { AttendanceModule } from './modules/AttendanceModule.tsx';
import { StaffPayrollModule } from './modules/StaffPayrollModule.tsx';
import { ExaminationsModule } from './modules/ExaminationsModule.tsx';
import { FeesFinanceModule } from './modules/FeesFinanceModule.tsx';
import { ParentPortalModule } from './modules/ParentPortalModule.tsx';
import { StudentPortalModule } from './modules/StudentPortalModule.tsx';
import { HomeworkLmsModule } from './modules/HomeworkLmsModule.tsx';
import { TransportModule } from './modules/TransportModule.tsx';
import { LibraryModule } from './modules/LibraryModule.tsx';
import { AiIntelligenceModule } from './modules/AiIntelligenceModule.tsx';
import { NotificationsModule } from './modules/NotificationsModule.tsx';
import { ReportsModule } from './modules/ReportsModule.tsx';

const ErpWorkspace: React.FC = () => {
  const { user, authLoading, seeding, schools, allowedModules } = useErp();
  const [activeModule, setActiveModule] = useState<ModuleKey>('overview');

  useEffect(() => {
    if (allowedModules.length > 0 && !allowedModules.includes(activeModule)) {
      setActiveModule(allowedModules[0]);
    }
  }, [allowedModules, activeModule]);

  if (authLoading || (user && seeding && schools.length === 0)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 rounded-full border-2 border-blue-700 border-t-transparent animate-spin mx-auto" />
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {seeding ? 'Provisioning Multi-School Workspace...' : 'Loading Academia Nova ERP...'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Connecting tenant collections and role permissions
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <SignInGate />;
  }

  const renderModule = () => {
    switch (activeModule) {
      case 'overview':
        return <OverviewModule onNavigate={setActiveModule} />;
      case 'super-admin':
        return <SuperAdminModule />;
      case 'admissions':
        return <AdmissionsModule />;
      case 'students':
        return <StudentsModule />;
      case 'timetable':
        return <TimetableModule />;
      case 'attendance':
        return <AttendanceModule />;
      case 'staff-payroll':
        return <StaffPayrollModule />;
      case 'examinations':
        return <ExaminationsModule />;
      case 'fees-finance':
        return <FeesFinanceModule />;
      case 'parent-portal':
        return <ParentPortalModule />;
      case 'student-portal':
        return <StudentPortalModule />;
      case 'homework-lms':
        return <HomeworkLmsModule />;
      case 'transport':
        return <TransportModule />;
      case 'library':
        return <LibraryModule />;
      case 'ai-intelligence':
        return <AiIntelligenceModule />;
      case 'notifications':
        return <NotificationsModule />;
      case 'reports':
        return <ReportsModule />;
      default:
        return <OverviewModule onNavigate={setActiveModule} />;
    }
  };

  return (
    <ErpLayout activeModule={activeModule} onSelectModule={setActiveModule}>
      {renderModule()}
    </ErpLayout>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ErpProvider>
        <ErpWorkspace />
      </ErpProvider>
    </ErrorBoundary>
  );
}
