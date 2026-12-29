<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\RolePermissionController;
use App\Http\Controllers\Api\ActivityLogController;
use App\Http\Controllers\Api\MasterDataController;
use App\Http\Controllers\Api\MasterChecklistController;
use App\Http\Controllers\Api\WorkPermitController;
use App\Http\Controllers\Api\PermitDocumentController;
use App\Http\Controllers\Api\MonitoringController;
use App\Http\Controllers\Api\FacilityAuditReportController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\NotificationController;

Route::prefix('v1')->group(function () {

    // --- PUBLIC ROUTES ---
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::get('/permits/verify/{token}', [WorkPermitController::class, 'verifyQrToken']);
    Route::get('/master/settings', [MasterDataController::class, 'getSettings']);

    // APAR Mobile QR Scanning & Dual-Tier HSE Inspection (Public Fast QR Access for Field Check)
    Route::get('/monitoring/scan/{code}', [MonitoringController::class, 'getAparByScanCode']);
    Route::post('/monitoring/scan/{code}/petugas', [MonitoringController::class, 'submitPetugasInspection']);
    Route::get('/monitoring/refill-summary', [MonitoringController::class, 'getRefillSummary']);
    Route::get('/monitoring/facilities/{id}/inspections', [MonitoringController::class, 'getFacilityInspections']);
    Route::get('/monitoring/inspections', [MonitoringController::class, 'getAllInspections']);
    Route::get('/monitoring/checklists/{category?}', [MasterChecklistController::class, 'getCategoryChecklists']);

    // --- PROTECTED ROUTES (SANCTUM) ---
    Route::middleware('auth:sanctum')->group(function () {

        // 1. Auth Profile
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::put('/auth/profile', [AuthController::class, 'updateProfile']);

        // 2. User Management (CRUD Pengguna)
        Route::get('/master/users', [UserController::class, 'index'])
            ->middleware('permission:rbac.users.view|rbac.roles.view|master.loc_vendor.view|master.loc_vendor.create|master.loc_vendor.edit');
        Route::post('/master/users', [UserController::class, 'store'])
            ->middleware('permission:rbac.users.create');
        Route::put('/master/users/{id}', [UserController::class, 'update'])
            ->middleware('permission:rbac.users.edit');
        Route::post('/master/users/{id}/reset-password', [UserController::class, 'resetPassword'])
            ->middleware('permission:rbac.users.manage');
        Route::delete('/master/users/{id}', [UserController::class, 'destroy'])
            ->middleware('permission:rbac.users.delete');

        // 3. Master Data Hak Akses (Roles & Permissions)
        Route::get('/master/roles', [RolePermissionController::class, 'indexRoles'])
            ->middleware('permission:rbac.roles.view|rbac.users.view|rbac.users.create|rbac.users.edit');
        Route::post('/master/roles', [RolePermissionController::class, 'storeRole'])
            ->middleware('permission:rbac.roles.create');
        Route::put('/master/roles/{id}', [RolePermissionController::class, 'updateRole'])
            ->middleware('permission:rbac.roles.edit');
        Route::delete('/master/roles/{id}', [RolePermissionController::class, 'destroyRole'])
            ->middleware('permission:rbac.roles.delete');
        Route::get('/master/permissions', [RolePermissionController::class, 'indexPermissions'])
            ->middleware('permission:rbac.roles.view|rbac.roles.create|rbac.roles.manage');
        Route::put('/master/roles/{id}/permissions', [RolePermissionController::class, 'updateRolePermissions'])
            ->middleware('permission:rbac.roles.manage');

        // 4. Master Data Operasional (Read-only option lists open to authenticated forms; write endpoints strictly guarded)
        Route::get('/master/locations', [MasterDataController::class, 'getLocations']);
        Route::post('/master/locations', [MasterDataController::class, 'storeLocation'])
            ->middleware('permission:master.loc_vendor.create');
        Route::put('/master/locations/{id}', [MasterDataController::class, 'updateLocation'])
            ->middleware('permission:master.loc_vendor.edit');
        Route::delete('/master/locations/{id}', [MasterDataController::class, 'deleteLocation'])
            ->middleware('permission:master.loc_vendor.delete');

        Route::get('/master/area-zones', [MasterDataController::class, 'getAreaZones']);
        Route::post('/master/area-zones', [MasterDataController::class, 'storeAreaZone'])
            ->middleware('permission:master.loc_vendor.create');
        Route::put('/master/area-zones/{id}', [MasterDataController::class, 'updateAreaZone'])
            ->middleware('permission:master.loc_vendor.edit');
        Route::delete('/master/area-zones/{id}', [MasterDataController::class, 'deleteAreaZone'])
            ->middleware('permission:master.loc_vendor.delete');

        Route::get('/master/facility-locations', [MasterDataController::class, 'getFacilityLocations']);
        Route::post('/master/facility-locations', [MasterDataController::class, 'storeFacilityLocation'])
            ->middleware('permission:master.loc_vendor.create');
        Route::put('/master/facility-locations/{id}', [MasterDataController::class, 'updateFacilityLocation'])
            ->middleware('permission:master.loc_vendor.edit');
        Route::delete('/master/facility-locations/{id}', [MasterDataController::class, 'deleteFacilityLocation'])
            ->middleware('permission:master.loc_vendor.delete');

        Route::get('/master/permit-types', [MasterDataController::class, 'getPermitTypes']);
        Route::post('/master/permit-types', [MasterDataController::class, 'storePermitType'])
            ->middleware('permission:master.permit_types.create');
        Route::put('/master/permit-types/{id}', [MasterDataController::class, 'updatePermitType'])
            ->middleware('permission:master.permit_types.edit');
        Route::put('/master/permit-types/{id}/ppes', [MasterDataController::class, 'updatePermitTypePpes'])
            ->middleware('permission:master.permit_types.manage');
        Route::delete('/master/permit-types/{id}', [MasterDataController::class, 'deletePermitType'])
            ->middleware('permission:master.permit_types.delete');

        Route::get('/master/ppe-options', [MasterDataController::class, 'getPpeOptions']);
        Route::post('/master/ppe-options', [MasterDataController::class, 'storePpeOption'])
            ->middleware('permission:master.ppe.create');
        Route::put('/master/ppe-options/{id}', [MasterDataController::class, 'updatePpeOption'])
            ->middleware('permission:master.ppe.edit');
        Route::delete('/master/ppe-options/{id}', [MasterDataController::class, 'deletePpeOption'])
            ->middleware('permission:master.ppe.delete');

        Route::get('/vendors', [MasterDataController::class, 'getVendors']);
        Route::post('/vendors', [MasterDataController::class, 'storeVendor'])
            ->middleware('permission:master.loc_vendor.create');
        Route::put('/vendors/{id}', [MasterDataController::class, 'updateVendor'])
            ->middleware('permission:master.loc_vendor.edit');
        Route::delete('/vendors/{id}', [MasterDataController::class, 'deleteVendor'])
            ->middleware('permission:master.loc_vendor.delete');

        Route::get('/master/safety-officers', [MasterDataController::class, 'getSafetyOfficers']);
        Route::post('/master/safety-officers', [MasterDataController::class, 'storeSafetyOfficer'])
            ->middleware('permission:master.loc_vendor.create|rbac.users.create');
        Route::put('/master/safety-officers/{id}', [MasterDataController::class, 'updateSafetyOfficer'])
            ->middleware('permission:master.loc_vendor.edit|rbac.users.edit');
        Route::delete('/master/safety-officers/{id}', [MasterDataController::class, 'deleteSafetyOfficer'])
            ->middleware('permission:master.loc_vendor.delete|rbac.users.delete');

        Route::get('/master/workflow-stages', [MasterDataController::class, 'getWorkflowStages']);
        Route::put('/master/settings', [MasterDataController::class, 'updateSettings'])
            ->middleware('permission:master.settings.edit|monitoring.gis.manage');
        Route::post('/master/upload-login-image', [MasterDataController::class, 'uploadLoginImage'])
            ->middleware('permission:master.settings.manage');
        Route::post('/master/reset-login-image', [MasterDataController::class, 'resetLoginImage'])
            ->middleware('permission:master.settings.manage');
        Route::post('/master/upload-company-logo', [MasterDataController::class, 'uploadCompanyLogo'])
            ->middleware('permission:master.settings.manage');
        Route::post('/master/reset-company-logo', [MasterDataController::class, 'resetCompanyLogo'])
            ->middleware('permission:master.settings.manage');

        // Master Data Checklist & Parameter Inspeksi K3
        Route::get('/master/checklists', [MasterChecklistController::class, 'index']);
        Route::post('/master/checklists', [MasterChecklistController::class, 'store'])
            ->middleware('permission:master.checklists.create');
        Route::put('/master/checklists/{id}', [MasterChecklistController::class, 'update'])
            ->middleware('permission:master.checklists.edit');
        Route::delete('/master/checklists/{id}', [MasterChecklistController::class, 'destroy'])
            ->middleware('permission:master.checklists.delete');
        Route::post('/master/checklists/reorder', [MasterChecklistController::class, 'reorder'])
            ->middleware('permission:master.checklists.manage');

        // 5. Work Permits Lifecycle
        Route::get('/permits/my-requests', [WorkPermitController::class, 'myRequests'])
            ->middleware('permission:permits.own.view|permits.request.view');
        Route::get('/permits/review-queue', [WorkPermitController::class, 'reviewQueue'])
            ->middleware('permission:review.pic.view|review.pic.approve|review.hse.view|review.hse.approve|review.ga_dept.view|review.ga_dept.approve|review.ga_div.view|review.ga_div.approve|review.close.manage');
        Route::get('/permits/history', [WorkPermitController::class, 'history'])
            ->middleware('permission:permits.history.view|permits.history.manage|permits.own.view');
        Route::get('/permits/eligible-extensions', [WorkPermitController::class, 'getEligibleExtensions'])
            ->middleware('permission:permits.request.create|permits.request.view');
        Route::post('/permits', [WorkPermitController::class, 'store'])
            ->middleware('permission:permits.request.create');
        Route::get('/permits/{id}', [WorkPermitController::class, 'show']);
        Route::post('/permits/{id}/approve', [WorkPermitController::class, 'approve']);
        Route::post('/permits/{id}/reject', [WorkPermitController::class, 'reject']);
        Route::post('/permits/{id}/extend', [WorkPermitController::class, 'extend'])
            ->middleware('permission:permits.request.create');
        Route::post('/permits/{id}/close', [WorkPermitController::class, 'closePermit'])
            ->middleware('permission:review.close.manage');

        // 6. Worker Documents (BPJS / Asuransi)
        Route::post('/permits/{id}/workers/{workerId}/documents', [PermitDocumentController::class, 'uploadWorkerDocument'])
            ->middleware('permission:workers.docs.create|permits.request.create');
        Route::put('/documents/{docId}/verify', [PermitDocumentController::class, 'verifyDocument'])
            ->middleware('permission:workers.docs.approve|workers.docs.manage');

        // 7. Monitoring & Inspeksi K3
        Route::get('/monitoring/facilities', [MonitoringController::class, 'getFacilities'])
            ->middleware('permission:monitoring.facilities.view|monitoring.inspections.view|monitoring.capa.view|monitoring.gis.view');
        Route::post('/monitoring/facilities', [MonitoringController::class, 'storeFacility'])
            ->middleware('permission:monitoring.facilities.create');
        Route::post('/monitoring/import-facilities', [MonitoringController::class, 'importFacilities'])
            ->middleware('permission:monitoring.facilities.create');
        Route::put('/monitoring/facilities/{id}', [MonitoringController::class, 'updateFacility'])
            ->middleware('permission:monitoring.facilities.edit');
        Route::delete('/monitoring/facilities/{id}', [MonitoringController::class, 'deleteFacility'])
            ->middleware('permission:monitoring.facilities.delete');
        Route::get('/monitoring/facilities/by-qr/{qrCodeId}', [MonitoringController::class, 'getFacilityByQrId'])
            ->middleware('permission:monitoring.facilities.view|monitoring.inspections.view|monitoring.gis.view');
        Route::post('/monitoring/facilities/{id}/refill', [MonitoringController::class, 'recordRefill'])
            ->middleware('permission:monitoring.capa.create|monitoring.capa.manage');
        Route::put('/monitoring/facilities/{id}/coordinates', [MonitoringController::class, 'updateFacilityCoordinates'])
            ->middleware('permission:monitoring.gis.edit|monitoring.facilities.edit');
        Route::get('/monitoring/alerts-summary', [MonitoringController::class, 'getAlertsSummary'])
            ->middleware('permission:monitoring.facilities.view|monitoring.inspections.view|monitoring.capa.view|monitoring.gis.view');
        Route::post('/monitoring/inspections', [MonitoringController::class, 'storeInspection'])
            ->middleware('permission:monitoring.inspections.create');
        Route::post('/monitoring/scan/{code}/pic', [MonitoringController::class, 'submitPicVerification'])
            ->middleware('permission:monitoring.inspections.approve');
        Route::get('/monitoring/audit-reports', [FacilityAuditReportController::class, 'index'])
            ->middleware('permission:monitoring.reports.view|monitoring.reports.create|monitoring.reports.approve_safety_officer|monitoring.reports.approve_section_head|monitoring.inspections.view|monitoring.facilities.view');
        Route::get('/monitoring/audit-reports/lookup', [FacilityAuditReportController::class, 'lookup'])
            ->middleware('permission:monitoring.reports.view|monitoring.reports.create|monitoring.reports.approve_safety_officer|monitoring.reports.approve_section_head|monitoring.inspections.view|monitoring.facilities.view');
        Route::get('/monitoring/audit-reports/{id}', [FacilityAuditReportController::class, 'show'])
            ->middleware('permission:monitoring.reports.view|monitoring.reports.create|monitoring.reports.approve_safety_officer|monitoring.reports.approve_section_head|monitoring.inspections.view|monitoring.facilities.view');
        Route::post('/monitoring/audit-reports/submit', [FacilityAuditReportController::class, 'submit'])
            ->middleware('permission:monitoring.reports.create');
        Route::post('/monitoring/audit-reports/{id}/approve', [FacilityAuditReportController::class, 'approve'])
            ->middleware('permission:monitoring.reports.approve_safety_officer|monitoring.reports.approve_section_head');
        Route::post('/monitoring/audit-reports/{id}/reject', [FacilityAuditReportController::class, 'reject'])
            ->middleware('permission:monitoring.reports.approve_safety_officer|monitoring.reports.approve_section_head');
        Route::post('/monitoring/capa', [MonitoringController::class, 'storeCapa'])
            ->middleware('permission:monitoring.capa.create|monitoring.capa.manage');
        Route::put('/monitoring/capa/{id}/close', [MonitoringController::class, 'closeCapa'])
            ->middleware('permission:monitoring.capa.approve|monitoring.capa.manage');
        Route::get('/monitoring/spi-metrics', [MonitoringController::class, 'getSpiMetrics'])
            ->middleware('permission:monitoring.facilities.view|monitoring.facilities.manage|monitoring.capa.view');
        Route::get('/monitoring/relocation-histories', [MonitoringController::class, 'getRelocationHistories'])
            ->middleware('permission:monitoring.facilities.view|monitoring.inspections.view|monitoring.gis.view');

        // 8. Dashboards
        Route::get('/dashboard/contractor', [DashboardController::class, 'contractorDashboard']);
        Route::get('/dashboard/hse', [DashboardController::class, 'hseDashboard'])
            ->middleware('permission:dashboard.permits.view|dashboard.monitoring.view|dashboard.k3_summary.view|review.hse.view|monitoring.facilities.view|monitoring.inspections.view|monitoring.capa.view|monitoring.gis.view|monitoring.reports.view|monitoring.reports.create|monitoring.reports.approve_safety_officer|monitoring.reports.approve_section_head');
        Route::get('/dashboard/ga', [DashboardController::class, 'gaDashboard'])
            ->middleware('permission:dashboard.permits.view|dashboard.monitoring.view|dashboard.k3_summary.view|review.ga_dept.view|review.ga_div.view');

        // 9. Notifications
        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::put('/notifications/{id}/read', [NotificationController::class, 'markAsRead']);

        // 10. System Activity / Audit Logs (Admin & RBAC Control)
        Route::get('/audit-logs', [ActivityLogController::class, 'index'])
            ->middleware('permission:rbac.roles.view|rbac.users.view');
    });
});
