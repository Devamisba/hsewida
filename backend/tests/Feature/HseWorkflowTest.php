<?php

namespace Tests\Feature;

use Tests\TestCase;
use App\Models\User;
use App\Models\WorkPermit;
use App\Models\SafetyFacility;
use App\Models\SafetyOfficer;
use App\Models\ActivityLog;
use App\Models\FacilityConsumableCycle;
use App\Models\FacilityInspection;
use App\Models\InspectionCapa;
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
     * Test 3: Full 4-Level Work Permit Approval, RBAC Isolation, Public QR Verify, Close, Reject & Extend.
     */
    public function test_submit_work_permit_and_approval_flow(): void
    {
        $vendorUser = User::where('email', 'vendor@hse.com')->first();
        $picUser = User::where('email', 'pic@hse.com')->first();
        $hseUser = User::where('email', 'hse@hse.com')->first();
        $gaDeptUser = User::where('email', 'ga_dept@hse.com')->first();
        $gaDivUser = User::where('email', 'ga_div@hse.com')->first();
        $inspektor = User::where('email', 'inspektor@hse.com')->first();
        $hseHead = User::where('email', 'hse_head@hse.com')->first();
        $safetyOfficer = SafetyOfficer::where('is_active', true)->first();

        $this->assertNotNull($safetyOfficer);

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

        // Unauthorized roles cannot approve Stage 1
        $this->actingAs($inspektor)->postJson("/api/v1/permits/{$permitId}/approve")->assertStatus(403);
        $this->actingAs($hseHead)->postJson("/api/v1/permits/{$permitId}/approve")->assertStatus(403);
        $this->actingAs($hseUser)->postJson("/api/v1/permits/{$permitId}/approve")->assertStatus(403);

        // 2. Level 1: PIC Widatra Approves -> Menunggu HSE
        $approvePicRes = $this->actingAs($picUser)->postJson("/api/v1/permits/{$permitId}/approve", [
            'note' => 'Disetujui oleh PIC Widatra untuk verifikasi HSE.',
        ]);
        $approvePicRes->assertStatus(200);
        $this->assertEquals('Menunggu HSE', $approvePicRes->json('data.status'));

        // 3. Level 2: HSE Review Queue & Approval (requires safety_officer_id; hse_section_head blocked)
        $hseQueueRes = $this->actingAs($hseUser)->getJson('/api/v1/permits/review-queue');
        $hseQueueRes->assertStatus(200);
        $this->assertNotNull(collect($hseQueueRes->json('data'))->firstWhere('id', $permitId));

        $this->actingAs($hseHead)->postJson("/api/v1/permits/{$permitId}/approve", [
            'safety_officer_id' => $safetyOfficer->id,
        ])->assertStatus(403);
        $this->actingAs($hseUser)->postJson("/api/v1/permits/{$permitId}/approve")->assertStatus(422);

        $approveHseRes = $this->actingAs($hseUser)->postJson("/api/v1/permits/{$permitId}/approve", [
            'safety_officer_id' => $safetyOfficer->id,
        ]);
        $approveHseRes->assertStatus(200);
        $this->assertEquals('Menunggu Dept Head HRD&GA', $approveHseRes->json('data.status'));

        // 4. Level 3: GA Dept Head Approves -> Menunggu Head Division HRD&GA
        $this->actingAs($gaDivUser)->postJson("/api/v1/permits/{$permitId}/approve")->assertStatus(403);
        $approveGaDept = $this->actingAs($gaDeptUser)->postJson("/api/v1/permits/{$permitId}/approve");
        $approveGaDept->assertStatus(200);
        $this->assertEquals('Menunggu Head Division HRD&GA', $approveGaDept->json('data.status'));

        // 5. Level 4: GA Div Head Approves -> Disetujui + QR Token active
        $approveGaDiv = $this->actingAs($gaDivUser)->postJson("/api/v1/permits/{$permitId}/approve");
        $approveGaDiv->assertStatus(200);
        $this->assertEquals('Disetujui', $approveGaDiv->json('data.status'));
        $qrToken = $approveGaDiv->json('data.qr_code_token');
        $this->assertNotEmpty($qrToken);

        // Public QR Verification endpoint
        $this->getJson("/api/v1/permits/verify/{$qrToken}")
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'Disetujui');

        // 6. Close Permit
        $this->actingAs($hseUser)->postJson("/api/v1/permits/{$permitId}/close", [
            'note' => 'Pekerjaan selesai dan housekeeping aman.',
        ])->assertStatus(200)
          ->assertJsonPath('data.status', 'Selesai');

        // 7. Reject Flow
        $rejectPermitRes = $this->actingAs($vendorUser)->postJson('/api/v1/permits', $permitPayload)->assertStatus(201);
        $rejectPermitId = $rejectPermitRes->json('data.id');
        $this->actingAs($picUser)->postJson("/api/v1/permits/{$rejectPermitId}/reject", [
            'reject_reason' => 'JSA belum mencantumkan pengendalian percikan api.',
        ])->assertStatus(200)
          ->assertJsonPath('data.status', 'Ditolak');

        // 8. Extend Flow (approved permit within extension window)
        $extParent = WorkPermit::find($permitId);
        $extParent->update([
            'status' => 'Disetujui',
            'start_date' => Carbon::today()->subDays(2)->toDateString(),
            'end_date' => Carbon::today()->addDays(1)->toDateString(),
            'project_end_date' => Carbon::today()->addDays(10)->toDateString(),
        ]);

        $eligibleRes = $this->actingAs($vendorUser)->getJson('/api/v1/permits/eligible-extensions')->assertStatus(200);
        $this->assertNotNull(collect($eligibleRes->json('data'))->firstWhere('id', $permitId));

        $this->actingAs($vendorUser)->postJson("/api/v1/permits/{$permitId}/extend")
            ->assertStatus(200)
            ->assertJsonPath('data.next_phase', 1);

        $extendPayload = $permitPayload;
        $extendPayload['requestType'] = 'Perpanjangan';
        $extendPayload['parentPermitId'] = $permitId;
        $extendPayload['mulaiKerja'] = Carbon::today()->addDays(2)->toDateString();
        $extendPayload['selesaiKerja'] = Carbon::today()->addDays(5)->toDateString();
        $this->actingAs($vendorUser)->postJson('/api/v1/permits', $extendPayload)
            ->assertStatus(201)
            ->assertJsonPath('data.status', 'Menunggu PIC Widatra')
            ->assertJsonPath('data.extension_phase', 1);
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

    /**
     * Test 6: Field QR Inspection, Safety Officer Verification RBAC, CAPA Creation/Closure & 3-Stage Audit Report Approval.
     */
    public function test_monitoring_capa_and_audit_report_approval_flows(): void
    {
        $inspektor = User::where('email', 'inspektor@hse.com')->first();
        $picK3 = User::where('email', 'pick3@hse.com')->first();
        $safetyOfficer = User::where('email', 'hse@hse.com')->first();
        $hseHead = User::where('email', 'hse_head@hse.com')->first();
        $location = Location::first();

        $apar = SafetyFacility::create([
            'code' => 'PHPUNIT-APAR-QR',
            'nama_item' => 'APAR Scan Test',
            'category' => 'apar',
            'tipe_item' => 'CONSUMABLE',
            'qr_code_id' => 'QR-PHPUNIT-APAR-QR',
            'location_id' => $location->id,
            'area_zone' => 'UMUM',
            'specifications' => [],
            'status' => 'Good',
            'status_aktif' => true,
        ]);
        FacilityConsumableCycle::create([
            'facility_id' => $apar->id,
            'expired_at' => Carbon::today()->addDays(800)->toDateString(),
            'threshold_warning_hari' => 30,
        ]);

        // 1. Petugas field inspection: rejected (422) without foto_bukti; succeeds (200) with foto_bukti -> status Critical, NOT in Refill Queue
        $this->actingAs($inspektor)->postJson("/api/v1/monitoring/scan/{$apar->code}/petugas", [
            'inspector_name' => 'Inspektor Lapangan Test',
            'notes' => 'Selang tabung retak saat cek lapangan.',
            'tbg' => true,
            'slg' => false,
            'nozz' => true,
            'sgl' => true,
            'lev' => true,
        ])->assertStatus(422);

        $petugasRes = $this->actingAs($inspektor)->postJson("/api/v1/monitoring/scan/{$apar->code}/petugas", [
            'inspector_name' => 'Inspektor Lapangan Test',
            'notes' => 'Selang tabung retak saat cek lapangan.',
            'tbg' => true,
            'slg' => false,
            'nozz' => true,
            'sgl' => true,
            'lev' => true,
            'foto_bukti' => 'data:image/jpeg;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        ]);
        $petugasRes->assertStatus(200);
        $this->assertNotEmpty($petugasRes->json('data.inspection.foto_bukti'));
        $inspId = $petugasRes->json('data.inspection.id');
        $apar->refresh();
        $this->assertEquals('Critical', $apar->status);
        $this->assertFalse($apar->needsRefillQueue($apar->latestInspection));

        // 2. Inspection Verification RBAC: Inspektor & HSE Section Head must be forbidden (403); PIC K3 / Safety Officer succeeds (200)
        $this->actingAs($inspektor)->postJson("/api/v1/monitoring/scan/{$apar->code}/pic", [
            'pic_name' => 'Test',
            'verification_status' => 'VERIFIED',
        ])->assertStatus(403);
        $this->actingAs($hseHead)->postJson("/api/v1/monitoring/scan/{$apar->code}/pic", [
            'pic_name' => 'Test',
            'verification_status' => 'VERIFIED',
        ])->assertStatus(403);
        $this->actingAs($picK3)->postJson("/api/v1/monitoring/scan/{$apar->code}/pic", [
            'pic_name' => $picK3->name,
            'verification_status' => 'REVISE',
            'verification_notes' => 'Segera ganti selang baru.',
        ])->assertStatus(200);

        // 3. CAPA Create & Close restores facility to Good / Pass
        $capaRes = $this->actingAs($safetyOfficer)->postJson('/api/v1/monitoring/capa', [
            'inspection_id' => $inspId,
            'finding_description' => 'Ganti selang APAR retak',
            'severity' => 'Kritis',
        ])->assertStatus(201);
        $capaId = $capaRes->json('data.id');

        $this->actingAs($safetyOfficer)->putJson("/api/v1/monitoring/capa/{$capaId}/close", [
            'note' => 'Selang baru sudah dipasang.',
        ])->assertStatus(200);
        $this->assertEquals('Good', $apar->fresh()->status);

        // 4. Audit Report 3-Stage Approval Flow (Inspektor -> Safety Officer -> HSE Section Head)
        $month = Carbon::now()->format('Y-m');

        // Inspektor without notes rejected (422); HSE Section Head submit blocked (403)
        $this->actingAs($inspektor)->postJson('/api/v1/monitoring/audit-reports/submit', [
            'report_month' => $month,
            'category' => 'apar',
            'area_zone' => 'UMUM',
            'notes' => '',
        ])->assertStatus(422);
        $this->actingAs($hseHead)->postJson('/api/v1/monitoring/audit-reports/submit', [
            'report_month' => $month,
            'category' => 'apar',
            'area_zone' => 'UMUM',
            'notes' => 'Test',
        ])->assertStatus(403);

        $reportRes = $this->actingAs($inspektor)->postJson('/api/v1/monitoring/audit-reports/submit', [
            'report_month' => $month,
            'category' => 'apar',
            'area_zone' => 'UMUM',
            'notes' => 'Laporan audit bulanan zona umum siap direview.',
        ])->assertStatus(201);
        $reportId = $reportRes->json('data.id');
        $this->assertEquals('PENDING_SAFETY_OFFICER', $reportRes->json('data.status'));

        // Stage 1: HSE Section Head & PIC K3 cannot approve Safety Officer stage (403); empty notes rejected (422); Safety Officer approves (200)
        $this->actingAs($hseHead)->postJson("/api/v1/monitoring/audit-reports/{$reportId}/approve", [
            'notes' => 'Test',
        ])->assertStatus(403);
        $this->actingAs($picK3)->postJson("/api/v1/monitoring/audit-reports/{$reportId}/approve", [
            'notes' => 'Test',
        ])->assertStatus(403);
        $this->actingAs($safetyOfficer)->postJson("/api/v1/monitoring/audit-reports/{$reportId}/approve", [
            'notes' => '',
        ])->assertStatus(422);

        $stage1Res = $this->actingAs($safetyOfficer)->postJson("/api/v1/monitoring/audit-reports/{$reportId}/approve", [
            'notes' => 'Sesuai hasil cek lapangan.',
        ])->assertStatus(200);
        $this->assertEquals('PENDING_HSE_HEAD', $stage1Res->json('data.status'));

        // Stage 2: Safety Officer cannot approve final stage (403); empty notes rejected (422); HSE Section Head approves (APPROVED)
        $this->actingAs($safetyOfficer)->postJson("/api/v1/monitoring/audit-reports/{$reportId}/approve", [
            'notes' => 'Test',
        ])->assertStatus(403);
        $this->actingAs($hseHead)->postJson("/api/v1/monitoring/audit-reports/{$reportId}/approve", [
            'notes' => '',
        ])->assertStatus(422);
        $stage2Res = $this->actingAs($hseHead)->postJson("/api/v1/monitoring/audit-reports/{$reportId}/approve", [
            'notes' => 'Disetujui final.',
        ])->assertStatus(200);
        $this->assertEquals('APPROVED', $stage2Res->json('data.status'));

        // 5. Safety Officer Direct Submit requires notes (422), skips Stage 1 -> PENDING_HSE_HEAD, then Reject Flow
        $this->actingAs($safetyOfficer)->postJson('/api/v1/monitoring/audit-reports/submit', [
            'report_month' => $month,
            'category' => 'hydrant',
            'area_zone' => 'ALL',
            'notes' => '',
        ])->assertStatus(422);

        $soSubmitRes = $this->actingAs($safetyOfficer)->postJson('/api/v1/monitoring/audit-reports/submit', [
            'report_month' => $month,
            'category' => 'hydrant',
            'area_zone' => 'ALL',
            'notes' => 'Pengajuan langsung Safety Officer.',
        ])->assertStatus(201);
        $soReportId = $soSubmitRes->json('data.id');
        $this->assertEquals('PENDING_HSE_HEAD', $soSubmitRes->json('data.status'));

        $this->actingAs($hseHead)->postJson("/api/v1/monitoring/audit-reports/{$soReportId}/reject", [
            'reject_reason' => 'Foto dokumentasi hydrant kurang lengkap.',
        ])->assertStatus(200)
          ->assertJsonPath('data.status', 'REJECTED');
    }

    /**
     * Test 7: Activity logs paginate 10 per page and automatically prune records older than 1 year.
     */
    public function test_activity_logs_pagination_and_one_year_retention(): void
    {
        $admin = User::where('email', 'admin@hse.com')->first();
        \Illuminate\Support\Facades\Cache::flush();

        // 1 expired log (> 1 year ago) + 11 recent logs
        $expiredLog = ActivityLog::create([
            'user_id' => $admin->id,
            'actor_name' => $admin->name,
            'actor_role' => 'System Administrator',
            'module' => 'work_permit',
            'action' => 'approve',
            'target_label' => 'OLD-LOG-EXPIRED',
            'description' => 'Log lama lebih dari 1 tahun',
            'created_at' => Carbon::now('Asia/Jakarta')->subYear()->subDays(2),
        ]);

        for ($i = 1; $i <= 11; $i++) {
            ActivityLog::create([
                'user_id' => $admin->id,
                'actor_name' => $admin->name,
                'actor_role' => 'System Administrator',
                'module' => 'work_permit',
                'action' => 'approve',
                'target_label' => "RECENT-LOG-{$i}",
                'description' => "Log terbaru {$i}",
                'created_at' => Carbon::now('Asia/Jakarta')->subMinutes($i),
            ]);
        }

        $resPage1 = $this->actingAs($admin)->getJson('/api/v1/audit-logs')->assertStatus(200);
        $this->assertNull(ActivityLog::find($expiredLog->id));
        $this->assertEquals(10, $resPage1->json('data.pagination.per_page'));
        $this->assertCount(10, $resPage1->json('data.items'));
        $this->assertGreaterThanOrEqual(11, $resPage1->json('data.pagination.total'));
        $this->assertGreaterThanOrEqual(2, $resPage1->json('data.pagination.last_page'));
    }
}
