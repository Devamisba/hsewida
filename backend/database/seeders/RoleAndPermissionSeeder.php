<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use App\Models\Role;
use App\Models\Permission;
use App\Support\RbacCatalog;

class RoleAndPermissionSeeder extends Seeder
{
    public function run(): void
    {
        $roles = [
            [
                'code' => 'pemohon',
                'name' => 'Vendor / Kontraktor',
                'description' => 'Mengajukan permohonan ijin kerja baru/perpanjangan, data pekerja, APD, dan JSA.',
            ],
            [
                'code' => 'pic_vendor',
                'name' => 'PIC Widatra (Internal)',
                'description' => 'Penanggung jawab internal PT Widatra Bhakti atas vendor. Melakukan review tahap 1.',
            ],
            [
                'code' => 'hse',
                'name' => 'Safety Officer',
                'description' => 'Melakukan review keselamatan tahap 2, validasi JSA, mitigasi risiko, verifikasi hasil inspeksi unit, dan approval laporan K3.',
            ],
            [
                'code' => 'inspektor',
                'name' => 'Inspektor K3 (Safety Unit Head)',
                'description' => 'Melakukan pemeriksaan fisik fasilitas K3 di lapangan lalu mengirim ke Safety Officer, serta membuat dan mengajukan Laporan Audit K3.',
            ],
            [
                'code' => 'hse_section_head',
                'name' => 'HSE Section Head',
                'description' => 'Melakukan persetujuan akhir (Final Approval) pada Laporan Monitoring & Audit K3 sebelum laporan resmi dicetak.',
            ],
            [
                'code' => 'pic_k3',
                'name' => 'PIC K3 (Monitoring & Inspeksi)',
                'description' => 'Penanggung jawab pemantauan fasilitas K3 lapangan (APAR, Hydrant, P3K), verifikasi hasil inspeksi petugas, dan pelaporan K3.',
            ],
            [
                'code' => 'ga_dept_head',
                'name' => 'HRD & GA Dept Head',
                'description' => 'Melakukan review administratif tahap 3 (validasi data pekerja eksternal, asuransi/BPJS, akses area).',
            ],
            [
                'code' => 'ga_div_head',
                'name' => 'HRD & GA Division Head',
                'description' => 'Melakukan validasi akhir tahap 4 (Final Sign-off) yang mengaktifkan status ijin kerja resmi.',
            ],
            [
                'code' => 'admin',
                'name' => 'System Administrator',
                'description' => 'Akses penuh ke konfigurasi sistem, master data, dan pengelolaan hak akses pengguna.',
            ],
        ];

        $roleModels = [];
        foreach ($roles as $roleData) {
            $roleModels[$roleData['code']] = Role::updateOrCreate(
                ['code' => $roleData['code']],
                $roleData
            );
        }

        $permissionModels = [];
        foreach (RbacCatalog::permissions() as $permData) {
            $permissionModels[$permData['code']] = Permission::updateOrCreate(
                ['code' => $permData['code']],
                $permData
            );
        }

        foreach (RbacCatalog::defaultRolePermissions() as $roleCode => $permCodes) {
            if (!isset($roleModels[$roleCode])) {
                continue;
            }
            $ids = [];
            foreach ($permCodes as $code) {
                if (isset($permissionModels[$code])) {
                    $ids[] = $permissionModels[$code]->id;
                }
            }
            $roleModels[$roleCode]->permissions()->sync($ids);
        }
    }
}
