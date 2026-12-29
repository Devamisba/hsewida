<?php

namespace Tests\Feature;

use Tests\TestCase;
use App\Models\User;
use App\Models\WorkPermit;
use App\Models\SafetyFacility;
use App\Models\FacilityConsumableCycle;
use App\Models\FacilityInspection;
use App\Models\Location;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\DatabaseTransactions;

class HseWorkflowTest extends TestCase
{
    use DatabaseTransactions;
    /**
     * Test 1: Authentication login returns token and user permissions.
     */
    public function test_login_returns_token_and_user_profile(): void
    {
        $response = $this->postJson('/api/v1/auth/login', [
            'email' => 'vendor@hse.com',
            'password' => 'password',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'user' => [
                        'email' => 'vendor@hse.com',
                        'role' => [
                            'code' => 'pemohon',
                        ],
                    ],
                ],
            ]);

        $this->assertNotEmpty($response->json('data.token'));
    }

    /**
     * Test 2: Master data endpoints & RBAC isolation on roles management.
     */
    public function test_master_data_endpoints(): void
    {
        $vendor = User::where('email', 'vendor@hse.com')->first();
        $admin = User::where('email', 'admin@hse.com')->first();

        // Locations
        $locResponse = $this->actingAs($vendor)->getJson('/api/v1/master/locations');
        $locResponse->assertStatus(200);
        $this->assertGreaterThan(0, count($locResponse->json('data')));

        // Permit Types
        $ptResponse = $this->actingAs($vendor)->getJson('/api/v1/master/permit-types');
        $ptResponse->assertStatus(200);
        $this->assertGreaterThan(0, count($ptResponse->json('data')));

        // Roles & Permissions: strictly forbidden for non-admin, allowed for admin
        $this->actingAs($vendor)->getJson('/api/v1/master/roles')->assertStatus(403);

        $rolesResponse = $this->actingAs($admin)->getJson('/api/v1/master/roles');
        $rolesResponse->assertStatus(200);
        $this->assertGreaterThan(0, count($rolesResponse->json('data')));
    }

    /**
     * Test 3: Submitting Work Permit with H-3 validation and auto-numbering.
     */
    public function test_submit_work_permit_and_approval_flow(): void
    {
        $vendorUser = User::where('email', 'vendor@hse.com')->first();
        $picUser = User::where('email', 'pic@hse.com')->first();
        $hseUser = User::where('email', 'hse@hse.com')->first();

        // 1. Submit Permit
        $permitPayload = [
            'requestType' => 'Baru',
            'namaKontraktor' => 'PT Maju Mundur',
            'jenisPekerjaan' => 'Uji Coba Otomasi Las Panel',
            'lokasi' => 'Area Pabrik 1',
            'mulaiKerja' => Carbon::today()->addDays(4)->toDateString(),
            'selesaiKerja' => Carbon::today()->addDays(6)->toDateString(),
            'jamKerjaMulai' => '08:00',
            'jamKerjaAkhir' => '17:00',
            'penanggungJawab' => 'Budi Santoso',
            'noHpPJ' => '081234567890',
            'pengawasPekerjaan' => 'Agus',
            'noHpPengawas' => '081298765432',
            'pengawasHse' => 'Dina',
            'noHpHse' => '087788990011',
            'permitTypes' => ['Hot Work', 'Work at Height'],
            'ppe' => ['Safety Helmet', 'Safety Shoes', 'Face Shield'],
            'workEquipment' => ['Mesin Las', 'Tangga'],
            'pekerja' => [
                [
                    'nama' => 'Pekerja 1',
                    'jabatan' => 'Welder',
                    'alamat' => 'Surabaya',
                    'id_card_photo' => 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
                ],
                [
                    'nama' => 'Pekerja 2',
                    'jabatan' => 'Fitter',
                    'alamat' => 'Sidoarjo',
                    'id_card_photo' => 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
                ],
            ],
            'jsa' => [
                [
                    'tahapan' => 'Persiapan',
                    'peralatan' => 'Kabel',
                    'potensi' => 'Korsleting',
                    'pengendalian' => 'Cek isolasi',
                    'tanggapDarurat' => 'APAR',
                ],
            ],
        ];

        $submitRes = $this->actingAs($vendorUser)->postJson('/api/v1/permits', $permitPayload);
        $submitRes->assertStatus(201);
        $permitId = $submitRes->json('data.id');
        $this->assertNotEmpty($submitRes->json('data.permit_number'));
        $this->assertEquals('Menunggu PIC Widatra', $submitRes->json('data.status'));

        // 2. PIC Widatra Approves
        $approvePicRes = $this->actingAs($picUser)->postJson("/api/v1/permits/{$permitId}/approve", [
            'note' => 'Disetujui oleh PIC Widatra untuk verifikasi HSE.',
        ]);
        $approvePicRes->assertStatus(200);
        $this->assertEquals('Menunggu HSE', $approvePicRes->json('data.status'));

        // 3. HSE Checks Review Queue
        $hseQueueRes = $this->actingAs($hseUser)->getJson('/api/v1/permits/review-queue');
        $hseQueueRes->assertStatus(200);
        $found = collect($hseQueueRes->json('data'))->firstWhere('id', $permitId);
        $this->assertNotNull($found);
    }

    /**
     * Test 4: Inspection of safety facilities.
     */
    public function test_safety_facility_inspection(): void
    {
        $hseUser = User::where('email', 'hse@hse.com')->first();
        $facility = SafetyFacility::first();

        $this->assertNotNull($facility);

        $inspectRes = $this->actingAs($hseUser)->postJson('/api/v1/monitoring/inspections', [
            'facility_id' => $facility->id,
            'checklist_results' => ['pressure' => 'OK', 'seal' => 'Intact', 'hose' => 'Good'],
            'result_status' => 'Pass',
            'notes' => 'Pemeriksaan rutin berkala',
        ]);

        $inspectRes->assertStatus(201);
        $this->assertEquals('Pass', $inspectRes->json('data.inspection.result_status'));
    }

    /**
     * Test 5: APAR vs P3K refill queue triggers (H-1 Tahun <= 365 days & P3K red checklist recovery).
     */
    public function test_apar_vs_p3k_refill_queue_rules(): void
    {
        $hseUser = User::where('email', 'hse@hse.com')->first();
        $location = Location::first();

        $aparH1 = SafetyFacility::create([
            'code' => 'PHPUNIT-APAR-H1',
            'nama_item' => 'APAR H-1 Tahun',
            'category' => 'apar',
            'tipe_item' => 'CONSUMABLE',
            'qr_code_id' => 'QR-PHPUNIT-APAR-H1',
            'location_id' => $location->id,
            'area_zone' => 'UMUM',
            'specifications' => [],
            'status' => 'Good',
            'status_aktif' => true,
        ]);
        FacilityConsumableCycle::create([
            'facility_id' => $aparH1->id,
            'expired_at' => Carbon::today()->addDays(250)->toDateString(),
            'threshold_warning_hari' => 30,
        ]);

        $aparDamaged = SafetyFacility::create([
            'code' => 'PHPUNIT-APAR-DMG',
            'nama_item' => 'APAR Rusak Fisik',
            'category' => 'apar',
            'tipe_item' => 'CONSUMABLE',
            'qr_code_id' => 'QR-PHPUNIT-APAR-DMG',
            'location_id' => $location->id,
            'area_zone' => 'UMUM',
            'specifications' => [],
            'status' => 'Critical',
            'status_aktif' => true,
        ]);
        FacilityConsumableCycle::create([
            'facility_id' => $aparDamaged->id,
            'expired_at' => Carbon::today()->addDays(900)->toDateString(),
            'threshold_warning_hari' => 30,
        ]);
        FacilityInspection::create([
            'facility_id' => $aparDamaged->id,
            'inspector_id' => $hseUser->id,
            'inspector_name' => 'Inspektor',
            'inspection_date' => Carbon::today()->toDateString(),
            'tipe_checklist' => 'CONSUMABLE_CHECK',
            'checklist_results' => [
                ['id' => 'slg', 'code' => 'SLG', 'label' => 'Selang (Hose)', 'passed' => false, 'jawaban' => 'Retak'],
            ],
            'result_status' => 'Fail',
        ]);

        $p3kRed = SafetyFacility::create([
            'code' => 'PHPUNIT-P3K-RED',
            'nama_item' => 'Kotak P3K Test',
            'category' => 'p3k',
            'tipe_item' => 'CONSUMABLE',
            'qr_code_id' => 'QR-PHPUNIT-P3K-RED',
            'location_id' => $location->id,
            'area_zone' => 'FACTORY 1',
            'specifications' => ['is_refill_queue' => true],
            'status' => 'Critical',
            'status_aktif' => true,
        ]);
        FacilityConsumableCycle::create([
            'facility_id' => $p3kRed->id,
            'expired_at' => Carbon::today()->addDays(600)->toDateString(),
            'threshold_warning_hari' => 30,
        ]);
        FacilityInspection::create([
            'facility_id' => $p3kRed->id,
            'inspector_id' => $hseUser->id,
            'inspector_name' => 'Inspektor',
            'inspection_date' => Carbon::today()->toDateString(),
            'tipe_checklist' => 'CONSUMABLE_CHECK',
            'checklist_results' => [
                ['id' => 'p3k_kasa_steril', 'code' => 'KASA', 'label' => 'Kasa Steril', 'passed' => false, 'jawaban' => 'Kurang'],
            ],
            'result_status' => 'Fail',
        ]);

        $summary = $this->actingAs($hseUser)->getJson('/api/v1/monitoring/refill-summary')->assertStatus(200);
        $list = collect($summary->json('data.list'));
        $codes = $list->pluck('code')->all();

        $this->assertContains('PHPUNIT-APAR-H1', $codes);
        $this->assertNotContains('PHPUNIT-APAR-DMG', $codes);
        $this->assertContains('PHPUNIT-P3K-RED', $codes);

        $p3kItem = $list->firstWhere('code', 'PHPUNIT-P3K-RED');
        $this->assertEquals('Kasa Steril', $p3kItem['failed_checklist_items'][0]['label']);

        // Record refill on P3K and verify full recovery
        $this->actingAs($hseUser)->postJson("/api/v1/monitoring/facilities/{$p3kRed->id}/refill", [
            'new_expired_at' => Carbon::today()->addDays(730)->toDateString(),
            'vendor_name' => 'Klinik Widatra',
            'notes' => 'Restock Kasa Steril selesai',
        ])->assertStatus(200);

        $afterRefill = $this->actingAs($hseUser)->getJson('/api/v1/monitoring/refill-summary')->assertStatus(200);
        $this->assertNotContains('PHPUNIT-P3K-RED', collect($afterRefill->json('data.list'))->pluck('code')->all());
    }
}
