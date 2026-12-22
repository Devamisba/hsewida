<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use App\Models\User;
use App\Models\Role;

class UserSeeder extends Seeder
{
    public function run(): void
    {
        $roles = Role::all()->keyBy('code');

        $users = [
            [
                'nik' => 'VN01',
                'name' => 'PT Yokohama',
                'email' => 'vendor@hse.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['pemohon']->id ?? null,
                'company_name' => 'PT Yokohama',
                'department' => 'Eksternal',
                'phone_number' => '081122334455',
            ],
            [
                'nik' => 'K302',
                'name' => 'PIC Widatra',
                'email' => 'pic@hse.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['pic_vendor']->id ?? null,
                'company_name' => 'PT Widatra Bhakti',
                'department' => 'Vendor Management',
                'phone_number' => '089988776655',
            ],
            [
                'nik' => 'K301',
                'name' => 'Ahli K3 Umum',
                'email' => 'hse@hse.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['hse']->id ?? null,
                'company_name' => 'PT Widatra Bhakti',
                'department' => 'Health Safety & Environment',
                'phone_number' => '085566778899',
            ],
            [
                'nik' => 'INSP01',
                'name' => 'Inspektor K3 (Safety Unit Head)',
                'email' => 'inspektor@hse.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['inspektor']->id ?? null,
                'company_name' => 'PT Widatra Bhakti',
                'department' => 'Health Safety & Environment',
                'phone_number' => '085511223344',
            ],
            [
                'nik' => 'HSE001',
                'name' => 'HSE Section Head',
                'email' => 'hse_head@hse.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['hse_section_head']->id ?? null,
                'company_name' => 'PT Widatra Bhakti',
                'department' => 'Health Safety & Environment',
                'phone_number' => '085599887766',
            ],
            [
                'nik' => 'PK10006',
                'name' => 'PIC K3 Widatra',
                'email' => 'pick3@hse.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['pic_k3']->id ?? null,
                'company_name' => 'PT Widatra Bhakti',
                'department' => 'Health Safety & Environment',
                'phone_number' => '081234567899',
            ],
            [
                'nik' => 'PK10007',
                'name' => 'PIC K3 Widatra',
                'email' => 'pick3@widatra.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['pic_k3']->id ?? null,
                'company_name' => 'PT Widatra Bhakti',
                'department' => 'Health Safety & Environment',
                'phone_number' => '081234567899',
            ],
            [
                'nik' => 'GA10004',
                'name' => 'P. Andaru',
                'email' => 'ga_dept@hse.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['ga_dept_head']->id ?? null,
                'company_name' => 'PT Widatra Bhakti',
                'department' => 'HRD & GA Department',
                'phone_number' => '081234567890',
            ],
            [
                'nik' => 'GA10005',
                'name' => 'P. Effendy',
                'email' => 'ga_div@hse.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['ga_div_head']->id ?? null,
                'company_name' => 'PT Widatra Bhakti',
                'department' => 'HRD & GA Division',
                'phone_number' => '082345678901',
            ],
            [
                'nik' => 'SA12345',
                'name' => 'System Administrator',
                'email' => 'admin@hse.com',
                'password' => Hash::make('password'),
                'role_id' => $roles['admin']->id ?? null,
                'company_name' => 'PT Widatra Bhakti',
                'department' => 'IT & Systems',
                'phone_number' => '081199001122',
            ],
        ];

        foreach ($users as $userData) {
            $exists = User::withTrashed()
                ->where('email', $userData['email'])
                ->orWhere('nik', $userData['nik'])
                ->exists();

            if (!$exists) {
                User::create($userData);
            }
        }
    }
}
