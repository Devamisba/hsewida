<?php

namespace App\Support;

/**
 * Single source of truth for granular module/submodule permissions
 * and default role assignments.
 */
class RbacCatalog
{
    /**
     * All granular permissions grouped by module.
     *
     * @return array<int, array{code: string, name: string, group: string}>
     */
    public static function permissions(): array
    {
        return [
            // Modul 1: Dashboard & Statistik
            ['code' => 'dashboard.permits.view', 'name' => 'Ringkasan Izin Kerja & Statistik (Lihat)', 'group' => 'Dashboard'],
            ['code' => 'dashboard.monitoring.view', 'name' => 'Monitor Vendor & Patroli Aktif (Lihat)', 'group' => 'Dashboard'],
            ['code' => 'dashboard.k3_summary.view', 'name' => 'Ringkasan Kesiapan Fasilitas K3 (Lihat)', 'group' => 'Dashboard'],

            // Modul 2: Pengajuan & Arsip Work Permit (Perizinan)
            ['code' => 'permits.request.view', 'name' => 'Pengajuan Izin Kerja (Lihat Form)', 'group' => 'Perizinan'],
            ['code' => 'permits.request.create', 'name' => 'Pengajuan Izin Kerja (Buat Baru / Perpanjangan)', 'group' => 'Perizinan'],
            ['code' => 'permits.request.edit', 'name' => 'Pengajuan Izin Kerja (Ajukan Ulang / Edit)', 'group' => 'Perizinan'],
            ['code' => 'permits.own.view', 'name' => 'Izin Saya (Lihat Daftar Sendiri)', 'group' => 'Perizinan'],
            ['code' => 'permits.own.manage', 'name' => 'Izin Saya (Cetak Lembar Izin & QR)', 'group' => 'Perizinan'],
            ['code' => 'permits.history.view', 'name' => 'Riwayat Izin Kerja (Lihat Arsip Sendiri)', 'group' => 'Perizinan'],
            ['code' => 'permits.history.manage', 'name' => 'Riwayat Izin Kerja (Lihat Semua & Ekspor Excel)', 'group' => 'Perizinan'],
            ['code' => 'permits.qr.view', 'name' => 'Verifikasi QR Publik / Gerbang (Lihat)', 'group' => 'Perizinan'],

            // Modul 3: Review & Otorisasi Berjenjang
            ['code' => 'review.pic.view', 'name' => 'Review Tahap 1 PIC Widatra (Lihat Antrean)', 'group' => 'Review Approval'],
            ['code' => 'review.pic.approve', 'name' => 'Review Tahap 1 PIC Widatra (Setujui / Tolak)', 'group' => 'Review Approval'],
            ['code' => 'review.hse.view', 'name' => 'Review Tahap 2 Safety Officer (Lihat Antrean)', 'group' => 'Review Approval'],
            ['code' => 'review.hse.approve', 'name' => 'Review Tahap 2 Safety Officer (Setujui / Tolak)', 'group' => 'Review Approval'],
            ['code' => 'review.ga_dept.view', 'name' => 'Review Tahap 3 HRD&GA Dept Head (Lihat Antrean)', 'group' => 'Review Approval'],
            ['code' => 'review.ga_dept.approve', 'name' => 'Review Tahap 3 HRD&GA Dept Head (Setujui / Tolak)', 'group' => 'Review Approval'],
            ['code' => 'review.ga_div.view', 'name' => 'Review Tahap 4 HRD&GA Div Head (Lihat Antrean)', 'group' => 'Review Approval'],
            ['code' => 'review.ga_div.approve', 'name' => 'Review Tahap 4 HRD&GA Div Head (Setujui / Tolak)', 'group' => 'Review Approval'],
            ['code' => 'review.close.manage', 'name' => 'Penutupan Izin Kerja / Close-Out (Kelola)', 'group' => 'Review Approval'],

            // Modul 4: Tenaga Kerja & Dokumen Pendukung
            ['code' => 'workers.data.view', 'name' => 'Data Tenaga Kerja & ID Card (Lihat)', 'group' => 'Tenaga Kerja'],
            ['code' => 'workers.data.create', 'name' => 'Data Tenaga Kerja & ID Card (Tambah)', 'group' => 'Tenaga Kerja'],
            ['code' => 'workers.data.edit', 'name' => 'Data Tenaga Kerja & ID Card (Ubah)', 'group' => 'Tenaga Kerja'],
            ['code' => 'workers.data.delete', 'name' => 'Data Tenaga Kerja & ID Card (Hapus)', 'group' => 'Tenaga Kerja'],
            ['code' => 'workers.docs.view', 'name' => 'Dokumen BPJS & Asuransi (Lihat)', 'group' => 'Tenaga Kerja'],
            ['code' => 'workers.docs.create', 'name' => 'Dokumen BPJS & Asuransi (Upload)', 'group' => 'Tenaga Kerja'],
            ['code' => 'workers.docs.approve', 'name' => 'Dokumen BPJS & Asuransi (Verifikasi)', 'group' => 'Tenaga Kerja'],
            ['code' => 'workers.docs.manage', 'name' => 'Dokumen BPJS & Asuransi (Kelola Penuh)', 'group' => 'Tenaga Kerja'],

            // Modul 5: Monitoring & Inspeksi Fasilitas K3
            ['code' => 'monitoring.facilities.view', 'name' => 'Data Unit Fasilitas K3 & SPI (Lihat)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.facilities.create', 'name' => 'Data Unit Fasilitas K3 & SPI (Tambah / Import)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.facilities.edit', 'name' => 'Data Unit Fasilitas K3 & SPI (Ubah)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.facilities.delete', 'name' => 'Data Unit Fasilitas K3 & SPI (Hapus)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.facilities.manage', 'name' => 'Data Unit Fasilitas K3 & SPI (Cetak QR & SPI)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.inspections.view', 'name' => 'Inspeksi K3 & Scan QR (Lihat)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.inspections.create', 'name' => 'Inspeksi K3 & Scan QR (Input Petugas Tier 1)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.inspections.approve', 'name' => 'Inspeksi K3 & Scan QR (Verifikasi PIC K3 Tier 2)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.inspections.manage', 'name' => 'Inspeksi K3 & Scan QR (Ekspor Laporan)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.capa.view', 'name' => 'Refill APAR/P3K & CAPA (Lihat)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.capa.create', 'name' => 'Refill APAR/P3K & CAPA (Catat Refill / Buka CAPA)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.capa.approve', 'name' => 'Refill APAR/P3K & CAPA (Tutup CAPA)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.capa.manage', 'name' => 'Refill APAR/P3K & CAPA (Kelola Penuh)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.gis.view', 'name' => 'Peta GIS & Geofence (Lihat Peta)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.gis.edit', 'name' => 'Peta GIS & Geofence (Atur Koordinat Unit)', 'group' => 'Monitoring K3'],
            ['code' => 'monitoring.gis.manage', 'name' => 'Peta GIS & Geofence (Atur Radius & Pusat Pabrik)', 'group' => 'Monitoring K3'],

            // Modul 6: Master Data Operasional Pabrik
            ['code' => 'master.permit_types.view', 'name' => 'Jenis Izin Kerja (Lihat)', 'group' => 'Master Data'],
            ['code' => 'master.permit_types.create', 'name' => 'Jenis Izin Kerja (Tambah)', 'group' => 'Master Data'],
            ['code' => 'master.permit_types.edit', 'name' => 'Jenis Izin Kerja (Ubah)', 'group' => 'Master Data'],
            ['code' => 'master.permit_types.delete', 'name' => 'Jenis Izin Kerja (Hapus)', 'group' => 'Master Data'],
            ['code' => 'master.permit_types.manage', 'name' => 'Jenis Izin Kerja (Mapping APD Wajib)', 'group' => 'Master Data'],
            ['code' => 'master.ppe.view', 'name' => 'Alat Pelindung Diri / APD (Lihat)', 'group' => 'Master Data'],
            ['code' => 'master.ppe.create', 'name' => 'Alat Pelindung Diri / APD (Tambah)', 'group' => 'Master Data'],
            ['code' => 'master.ppe.edit', 'name' => 'Alat Pelindung Diri / APD (Ubah)', 'group' => 'Master Data'],
            ['code' => 'master.ppe.delete', 'name' => 'Alat Pelindung Diri / APD (Hapus)', 'group' => 'Master Data'],
            ['code' => 'master.loc_vendor.view', 'name' => 'Lokasi Pabrik & Rekanan Vendor (Lihat)', 'group' => 'Master Data'],
            ['code' => 'master.loc_vendor.create', 'name' => 'Lokasi Pabrik & Rekanan Vendor (Tambah)', 'group' => 'Master Data'],
            ['code' => 'master.loc_vendor.edit', 'name' => 'Lokasi Pabrik & Rekanan Vendor (Ubah)', 'group' => 'Master Data'],
            ['code' => 'master.loc_vendor.delete', 'name' => 'Lokasi Pabrik & Rekanan Vendor (Hapus)', 'group' => 'Master Data'],
            ['code' => 'master.settings.view', 'name' => 'Kebijakan K3, Workflow & Branding (Lihat)', 'group' => 'Master Data'],
            ['code' => 'master.settings.edit', 'name' => 'Kebijakan K3, Workflow & Branding (Ubah Pengaturan)', 'group' => 'Master Data'],
            ['code' => 'master.settings.manage', 'name' => 'Kebijakan K3, Workflow & Branding (Upload Branding)', 'group' => 'Master Data'],
            ['code' => 'master.checklists.view', 'name' => 'Checklist & Parameter K3 (Lihat)', 'group' => 'Master Data'],
            ['code' => 'master.checklists.create', 'name' => 'Checklist & Parameter K3 (Tambah)', 'group' => 'Master Data'],
            ['code' => 'master.checklists.edit', 'name' => 'Checklist & Parameter K3 (Ubah)', 'group' => 'Master Data'],
            ['code' => 'master.checklists.delete', 'name' => 'Checklist & Parameter K3 (Hapus)', 'group' => 'Master Data'],
            ['code' => 'master.checklists.manage', 'name' => 'Checklist & Parameter K3 (Atur Urutan Tampil)', 'group' => 'Master Data'],

            // Modul 7: Manajemen Pengguna & RBAC
            ['code' => 'rbac.users.view', 'name' => 'Daftar Pengguna (Lihat)', 'group' => 'Manajemen RBAC'],
            ['code' => 'rbac.users.create', 'name' => 'Daftar Pengguna (Tambah)', 'group' => 'Manajemen RBAC'],
            ['code' => 'rbac.users.edit', 'name' => 'Daftar Pengguna (Ubah)', 'group' => 'Manajemen RBAC'],
            ['code' => 'rbac.users.delete', 'name' => 'Daftar Pengguna (Hapus)', 'group' => 'Manajemen RBAC'],
            ['code' => 'rbac.users.manage', 'name' => 'Daftar Pengguna (Reset Password)', 'group' => 'Manajemen RBAC'],
            ['code' => 'rbac.roles.view', 'name' => 'Peran & Matriks RBAC (Lihat)', 'group' => 'Manajemen RBAC'],
            ['code' => 'rbac.roles.create', 'name' => 'Peran & Matriks RBAC (Tambah Role)', 'group' => 'Manajemen RBAC'],
            ['code' => 'rbac.roles.edit', 'name' => 'Peran & Matriks RBAC (Ubah Role)', 'group' => 'Manajemen RBAC'],
            ['code' => 'rbac.roles.delete', 'name' => 'Peran & Matriks RBAC (Hapus Role)', 'group' => 'Manajemen RBAC'],
            ['code' => 'rbac.roles.manage', 'name' => 'Peran & Matriks RBAC (Atur Permission Matrix)', 'group' => 'Manajemen RBAC'],
        ];
    }

    /**
     * Default granular permission codes per built-in role.
     *
     * @return array<string, array<int, string>>
     */
    public static function defaultRolePermissions(): array
    {
        $allCodes = array_column(self::permissions(), 'code');

        $allMonitoring = array_values(array_filter(
            $allCodes,
            fn (string $code) => str_starts_with($code, 'monitoring.')
        ));

        $allOperationalMaster = array_values(array_filter(
            $allCodes,
            fn (string $code) => str_starts_with($code, 'master.') && $code !== 'master.settings.manage'
        ));

        return [
            'pemohon' => [
                'dashboard.permits.view',
                'permits.request.view',
                'permits.request.create',
                'permits.request.edit',
                'permits.own.view',
                'permits.own.manage',
                'permits.history.view',
                'permits.qr.view',
                'workers.data.view',
                'workers.data.create',
                'workers.data.edit',
                'workers.data.delete',
                'workers.docs.view',
                'workers.docs.create',
            ],
            'pic_vendor' => [
                'dashboard.permits.view',
                'permits.history.view',
                'permits.history.manage',
                'permits.qr.view',
                'review.pic.view',
                'review.pic.approve',
                'review.close.manage',
                'workers.data.view',
                'workers.docs.view',
            ],
            'hse' => array_values(array_unique(array_merge([
                'dashboard.permits.view',
                'dashboard.monitoring.view',
                'dashboard.k3_summary.view',
                'permits.request.view',
                'permits.request.create',
                'permits.request.edit',
                'permits.own.view',
                'permits.own.manage',
                'permits.history.view',
                'permits.history.manage',
                'permits.qr.view',
                'review.hse.view',
                'review.hse.approve',
                'review.close.manage',
                'workers.data.view',
                'workers.data.create',
                'workers.data.edit',
                'workers.data.delete',
                'workers.docs.view',
            ], $allMonitoring, $allOperationalMaster))),
            'pic_k3' => array_values(array_unique(array_merge([
                'dashboard.permits.view',
                'dashboard.monitoring.view',
                'dashboard.k3_summary.view',
                'permits.request.view',
                'permits.request.create',
                'permits.request.edit',
                'permits.own.view',
                'permits.own.manage',
                'permits.history.view',
                'permits.history.manage',
                'permits.qr.view',
                'review.hse.view',
                'review.hse.approve',
                'review.close.manage',
                'workers.data.view',
                'workers.data.create',
                'workers.data.edit',
                'workers.data.delete',
                'workers.docs.view',
            ], $allMonitoring))),
            'ga_dept_head' => array_values(array_unique(array_merge([
                'dashboard.permits.view',
                'dashboard.monitoring.view',
                'permits.history.view',
                'permits.history.manage',
                'permits.qr.view',
                'review.ga_dept.view',
                'review.ga_dept.approve',
                'workers.data.view',
                'workers.docs.view',
                'workers.docs.approve',
                'workers.docs.manage',
                'rbac.users.view',
                'rbac.users.create',
                'rbac.users.edit',
                'rbac.users.delete',
                'rbac.users.manage',
                'rbac.roles.view',
            ], $allOperationalMaster))),
            'ga_div_head' => array_values(array_unique(array_merge([
                'dashboard.permits.view',
                'dashboard.monitoring.view',
                'permits.history.view',
                'permits.history.manage',
                'permits.qr.view',
                'review.ga_div.view',
                'review.ga_div.approve',
                'workers.data.view',
                'workers.docs.view',
                'workers.docs.approve',
                'workers.docs.manage',
                'rbac.users.view',
                'rbac.users.create',
                'rbac.users.edit',
                'rbac.users.delete',
                'rbac.users.manage',
                'rbac.roles.view',
            ], $allOperationalMaster))),
            'admin' => $allCodes,
        ];
    }

    /**
     * Map legacy permission codes (17-permission schema) to granular codes
     * so custom roles created before migration keep equivalent access.
     *
     * @return array<string, array<int, string>>
     */
    public static function legacyPermissionMapping(): array
    {
        return [
            'permits.create' => ['permits.request.view', 'permits.request.create', 'permits.request.edit', 'workers.data.view', 'workers.data.create', 'workers.data.edit', 'workers.data.delete'],
            'permits.view_own' => ['dashboard.permits.view', 'permits.own.view', 'permits.own.manage', 'permits.history.view', 'workers.data.view'],
            'permits.view_all' => ['dashboard.permits.view', 'dashboard.monitoring.view', 'permits.history.view', 'permits.history.manage', 'workers.data.view'],
            'permits.review_pic' => ['review.pic.view', 'review.pic.approve'],
            'permits.review_hse' => ['review.hse.view', 'review.hse.approve', 'review.close.manage'],
            'permits.review_ga_dept' => ['review.ga_dept.view', 'review.ga_dept.approve'],
            'permits.review_ga_div' => ['review.ga_div.view', 'review.ga_div.approve'],
            'permits.verify_qr' => ['permits.qr.view'],
            'documents.upload' => ['workers.docs.view', 'workers.docs.create'],
            'documents.verify' => ['workers.docs.view', 'workers.docs.approve', 'workers.docs.manage'],
            'monitoring.view' => ['dashboard.k3_summary.view', 'monitoring.facilities.view', 'monitoring.inspections.view', 'monitoring.capa.view', 'monitoring.gis.view'],
            'inspections.create' => ['monitoring.inspections.view', 'monitoring.inspections.create', 'monitoring.inspections.approve'],
            'capa.manage' => ['monitoring.capa.view', 'monitoring.capa.create', 'monitoring.capa.approve', 'monitoring.capa.manage'],
            'master.vendors' => ['master.loc_vendor.view', 'master.loc_vendor.create', 'master.loc_vendor.edit', 'master.loc_vendor.delete'],
            'master.locations' => ['master.loc_vendor.view', 'master.loc_vendor.create', 'master.loc_vendor.edit', 'master.loc_vendor.delete'],
            'master.permit_options' => ['master.permit_types.view', 'master.permit_types.create', 'master.permit_types.edit', 'master.permit_types.delete', 'master.permit_types.manage', 'master.ppe.view', 'master.ppe.create', 'master.ppe.edit', 'master.ppe.delete'],
            'master.roles' => ['rbac.users.view', 'rbac.users.create', 'rbac.users.edit', 'rbac.users.delete', 'rbac.users.manage', 'rbac.roles.view', 'rbac.roles.create', 'rbac.roles.edit', 'rbac.roles.delete', 'rbac.roles.manage'],
        ];
    }
}
