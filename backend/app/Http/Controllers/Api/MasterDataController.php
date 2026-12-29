<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\AreaZone;
use App\Models\FacilityLocation;
use App\Models\Location;
use App\Models\PermitTypeOption;
use App\Models\PpeOption;
use App\Models\SafetyFacility;
use App\Models\Vendor;
use App\Models\SafetyOfficer;
use App\Support\ActivityLogger;
use App\Models\SystemSetting;
use Illuminate\Support\Facades\DB;

class MasterDataController extends Controller
{
    // --- LOCATIONS ---
    public function getLocations(Request $request)
    {
        $query = Location::query();
        if ($request->boolean('active_only', false)) {
            $query->where('is_active', true);
        }
        return response()->json(['success' => true, 'data' => $query->orderBy('name')->get()]);
    }

    public function storeLocation(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|unique:locations,name|max:100',
            'description' => 'nullable|string|max:255',
        ]);
        $loc = Location::create($validated);
        return response()->json(['success' => true, 'message' => 'Lokasi berhasil ditambahkan.', 'data' => $loc], 201);
    }

    public function updateLocation(Request $request, $id)
    {
        $loc = Location::findOrFail($id);
        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:100|unique:locations,name,' . $loc->id,
            'description' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
        ]);
        $loc->update($validated);
        return response()->json(['success' => true, 'message' => 'Lokasi berhasil diperbarui.', 'data' => $loc]);
    }

    public function deleteLocation($id)
    {
        $loc = Location::findOrFail($id);
        $loc->delete();
        return response()->json(['success' => true, 'message' => 'Lokasi berhasil dihapus.']);
    }

    // --- FACILITY LOCATIONS (MASTER DATA LOKASI KHUSUS FASILITAS K3) ---
    public function getFacilityLocations(Request $request)
    {
        $query = FacilityLocation::query();
        if ($request->boolean('active_only', false)) {
            $query->where('is_active', true);
        }
        return response()->json([
            'success' => true,
            'data' => $query->orderBy('name')->get(),
        ]);
    }

    public function storeFacilityLocation(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:150',
            'description' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
        ]);

        $name = trim($validated['name']);
        if (FacilityLocation::whereRaw('LOWER(name) = ?', [mb_strtolower($name)])->exists()) {
            return response()->json([
                'success' => false,
                'message' => "Lokasi fasilitas K3 \"{$name}\" sudah terdaftar.",
            ], 422);
        }

        $facLoc = FacilityLocation::create([
            'name' => $name,
            'description' => isset($validated['description']) && trim($validated['description']) !== ''
                ? trim($validated['description'])
                : null,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return response()->json([
            'success' => true,
            'message' => "Lokasi fasilitas K3 \"{$facLoc->name}\" berhasil ditambahkan.",
            'data' => $facLoc,
        ], 201);
    }

    public function updateFacilityLocation(Request $request, $id)
    {
        $facLoc = FacilityLocation::findOrFail($id);
        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:150',
            'description' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
        ]);

        $newName = isset($validated['name']) ? trim($validated['name']) : $facLoc->name;
        if (
            mb_strtolower($newName) !== mb_strtolower($facLoc->name) &&
            FacilityLocation::where('id', '!=', $facLoc->id)->whereRaw('LOWER(name) = ?', [mb_strtolower($newName)])->exists()
        ) {
            return response()->json([
                'success' => false,
                'message' => "Lokasi fasilitas K3 \"{$newName}\" sudah terdaftar.",
            ], 422);
        }

        $facLoc->name = $newName;
        if (array_key_exists('description', $validated)) {
            $facLoc->description = filled($validated['description']) ? trim($validated['description']) : null;
        }
        if (array_key_exists('is_active', $validated)) {
            $facLoc->is_active = (bool) $validated['is_active'];
        }
        $facLoc->save();

        return response()->json([
            'success' => true,
            'message' => "Lokasi fasilitas K3 \"{$facLoc->name}\" berhasil diperbarui.",
            'data' => $facLoc,
        ]);
    }

    public function deleteFacilityLocation($id)
    {
        $facLoc = FacilityLocation::findOrFail($id);
        $usageCount = SafetyFacility::where('facility_location_id', $facLoc->id)->count();

        if ($usageCount > 0) {
            return response()->json([
                'success' => false,
                'message' => "Lokasi \"{$facLoc->name}\" masih dipakai oleh {$usageCount} unit fasilitas K3. Pindahkan unit terlebih dahulu atau ubah status menjadi Nonaktif.",
            ], 422);
        }

        $facLoc->delete();
        return response()->json([
            'success' => true,
            'message' => "Lokasi fasilitas K3 \"{$facLoc->name}\" berhasil dihapus.",
        ]);
    }

    // --- AREA ZONES (ZONA KAWASAN) ---
    public function getAreaZones(Request $request)
    {
        $query = AreaZone::query();
        if ($request->boolean('active_only', false)) {
            $query->where('is_active', true);
        }
        return response()->json([
            'success' => true,
            'data' => $query->orderBy('id')->get(),
        ]);
    }

    public function storeAreaZone(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:100',
            'description' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
        ]);

        $normalizedName = strtoupper(trim($validated['name']));
        if (AreaZone::whereRaw('UPPER(name) = ?', [$normalizedName])->exists()) {
            return response()->json([
                'success' => false,
                'message' => "Zona kawasan \"{$normalizedName}\" sudah terdaftar.",
            ], 422);
        }

        $zone = AreaZone::create([
            'name' => $normalizedName,
            'description' => isset($validated['description']) && trim($validated['description']) !== ''
                ? trim($validated['description'])
                : null,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return response()->json([
            'success' => true,
            'message' => "Zona kawasan \"{$zone->name}\" berhasil ditambahkan.",
            'data' => $zone,
        ], 201);
    }

    public function updateAreaZone(Request $request, $id)
    {
        $zone = AreaZone::findOrFail($id);
        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:100',
            'description' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
        ]);

        $oldName = $zone->name;
        $newName = isset($validated['name']) ? strtoupper(trim($validated['name'])) : $oldName;

        if ($newName !== $oldName && AreaZone::where('id', '!=', $zone->id)->whereRaw('UPPER(name) = ?', [$newName])->exists()) {
            return response()->json([
                'success' => false,
                'message' => "Zona kawasan \"{$newName}\" sudah terdaftar.",
            ], 422);
        }

        DB::transaction(function () use ($zone, $validated, $oldName, $newName) {
            $zone->name = $newName;
            if (array_key_exists('description', $validated)) {
                $zone->description = filled($validated['description']) ? trim($validated['description']) : null;
            }
            if (array_key_exists('is_active', $validated)) {
                $zone->is_active = (bool) $validated['is_active'];
            }
            $zone->save();

            // Sinkronkan nama zona pada fasilitas K3 yang sudah terdaftar
            if ($newName !== $oldName) {
                SafetyFacility::where('area_zone', $oldName)->update(['area_zone' => $newName]);
            }
        });

        return response()->json([
            'success' => true,
            'message' => "Zona kawasan \"{$zone->name}\" berhasil diperbarui.",
            'data' => $zone,
        ]);
    }

    public function deleteAreaZone($id)
    {
        $zone = AreaZone::findOrFail($id);
        $usageCount = SafetyFacility::where('area_zone', $zone->name)->count();

        if ($usageCount > 0) {
            return response()->json([
                'success' => false,
                'message' => "Zona \"{$zone->name}\" masih digunakan oleh {$usageCount} unit fasilitas K3. Pindahkan unit terlebih dahulu atau ubah status zona menjadi Non-aktif.",
            ], 422);
        }

        $zone->delete();
        return response()->json([
            'success' => true,
            'message' => "Zona kawasan \"{$zone->name}\" berhasil dihapus.",
        ]);
    }

    // --- PERMIT TYPES ---
    public function getPermitTypes(Request $request)
    {
        $query = PermitTypeOption::with('defaultPpes');
        if ($request->boolean('active_only', false)) {
            $query->where('is_active', true);
        }
        return response()->json(['success' => true, 'data' => $query->orderBy('name')->get()]);
    }

    public function storePermitType(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|unique:permit_type_options,name|max:100',
            'risk_level' => 'sometimes|nullable|in:High Risk,General Risk',
            'is_active' => 'sometimes|boolean',
            'ppe_ids' => 'sometimes|nullable|array',
            'ppe_ids.*' => 'exists:ppe_options,id',
        ]);

        $pt = PermitTypeOption::create([
            'name' => $validated['name'],
            'risk_level' => $validated['risk_level'] ?? 'General Risk',
            'is_active' => $validated['is_active'] ?? true,
        ]);

        if (isset($validated['ppe_ids']) && is_array($validated['ppe_ids'])) {
            $pt->defaultPpes()->sync($validated['ppe_ids']);
        }

        return response()->json([
            'success' => true,
            'message' => 'Opsi kategori izin berhasil ditambahkan.',
            'data' => $pt->load('defaultPpes')
        ], 201);
    }

    public function updatePermitType(Request $request, $id)
    {
        $pt = PermitTypeOption::findOrFail($id);
        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:100|unique:permit_type_options,name,' . $pt->id,
            'risk_level' => 'sometimes|nullable|in:High Risk,General Risk',
            'is_active' => 'sometimes|boolean',
            'ppe_ids' => 'sometimes|nullable|array',
            'ppe_ids.*' => 'exists:ppe_options,id',
        ]);

        $pt->update($request->only(['name', 'risk_level', 'is_active']));

        if ($request->has('ppe_ids')) {
            $pt->defaultPpes()->sync($request->input('ppe_ids', []));
        }

        return response()->json([
            'success' => true,
            'message' => 'Kategori izin berhasil diperbarui.',
            'data' => $pt->load('defaultPpes')
        ]);
    }

    public function updatePermitTypePpes(Request $request, $id)
    {
        $pt = PermitTypeOption::findOrFail($id);
        $validated = $request->validate([
            'ppe_ids' => 'present|array',
            'ppe_ids.*' => 'exists:ppe_options,id',
        ]);

        $pt->defaultPpes()->sync($validated['ppe_ids']);

        return response()->json([
            'success' => true,
            'message' => 'Standar APD wajib K3 berhasil diperbarui.',
            'data' => $pt->load('defaultPpes'),
        ]);
    }

    public function deletePermitType($id)
    {
        $pt = PermitTypeOption::findOrFail($id);
        $pt->delete();
        return response()->json(['success' => true, 'message' => 'Kategori izin berhasil dihapus.']);
    }

    // --- PPE OPTIONS ---
    public function getPpeOptions(Request $request)
    {
        $query = PpeOption::query();
        if ($request->boolean('active_only', false)) {
            $query->where('is_active', true);
        }
        return response()->json(['success' => true, 'data' => $query->orderBy('name')->get()]);
    }

    public function storePpeOption(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|unique:ppe_options,name|max:100',
            'category' => 'nullable|string|max:100',
            'description' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
        ]);
        $ppe = PpeOption::create($validated);
        return response()->json(['success' => true, 'message' => 'Opsi APD berhasil ditambahkan.', 'data' => $ppe], 201);
    }

    public function updatePpeOption(Request $request, $id)
    {
        $ppe = PpeOption::findOrFail($id);
        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:100|unique:ppe_options,name,' . $ppe->id,
            'category' => 'nullable|string|max:100',
            'description' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
        ]);
        $ppe->update($validated);
        return response()->json(['success' => true, 'message' => 'Opsi APD berhasil diperbarui.', 'data' => $ppe]);
    }

    public function deletePpeOption($id)
    {
        $ppe = PpeOption::findOrFail($id);
        $ppe->delete();
        return response()->json(['success' => true, 'message' => 'Opsi APD berhasil dihapus.']);
    }

    // --- VENDORS ---
    public function getVendors(Request $request)
    {
        $vendors = Vendor::with('picVendorUser:id,name,email,phone_number')
            ->withCount('workPermits')
            ->orderBy('company_name')
            ->get();
        return response()->json(['success' => true, 'data' => $vendors]);
    }

    public function storeVendor(Request $request)
    {
        $validated = $request->validate([
            'company_name' => 'required|string|max:255',
            'address' => 'nullable|string',
            'main_contact_name' => 'nullable|string|max:255',
            'main_contact_phone' => 'nullable|string|max:50',
            'pic_vendor_user_id' => 'nullable|exists:users,id',
            'status' => 'sometimes|in:Aktif,Nonaktif,Blacklist',
        ]);
        $vendor = Vendor::create($validated);
        return response()->json(['success' => true, 'message' => 'Vendor berhasil didaftarkan.', 'data' => $vendor->load('picVendorUser')], 201);
    }

    public function updateVendor(Request $request, $id)
    {
        $vendor = Vendor::findOrFail($id);
        $validated = $request->validate([
            'company_name' => 'sometimes|required|string|max:255',
            'address' => 'nullable|string',
            'main_contact_name' => 'nullable|string|max:255',
            'main_contact_phone' => 'nullable|string|max:50',
            'pic_vendor_user_id' => 'nullable|exists:users,id',
            'status' => 'sometimes|in:Aktif,Nonaktif,Blacklist',
        ]);
        $vendor->update($validated);
        return response()->json(['success' => true, 'message' => 'Data vendor berhasil diperbarui.', 'data' => $vendor->load('picVendorUser')]);
    }

    public function deleteVendor($id)
    {
        $vendor = Vendor::findOrFail($id);
        $vendor->delete();
        return response()->json(['success' => true, 'message' => 'Vendor berhasil dihapus.']);
    }

    // --- SAFETY OFFICERS (PEJABAT APPROVER K3) ---
    public function getSafetyOfficers(Request $request)
    {
        $query = SafetyOfficer::query();
        if ($request->boolean('active_only', false)) {
            $query->where('is_active', true);
        }
        return response()->json([
            'success' => true,
            'data' => $query->orderBy('name')->get(),
        ]);
    }

    public function storeSafetyOfficer(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:120',
            'phone_number' => 'nullable|string|max:50',
            'is_active' => 'sometimes|boolean',
        ]);
        $officer = SafetyOfficer::create([
            'name' => trim($validated['name']),
            'phone_number' => isset($validated['phone_number']) ? trim($validated['phone_number']) : null,
            'is_active' => $validated['is_active'] ?? true,
        ]);
        return response()->json([
            'success' => true,
            'message' => "Safety Officer {$officer->name} berhasil ditambahkan.",
            'data' => $officer,
        ], 201);
    }

    public function updateSafetyOfficer(Request $request, $id)
    {
        $officer = SafetyOfficer::findOrFail($id);
        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:120',
            'phone_number' => 'nullable|string|max:50',
            'is_active' => 'sometimes|boolean',
        ]);
        $officer->update([
            'name' => isset($validated['name']) ? trim($validated['name']) : $officer->name,
            'phone_number' => array_key_exists('phone_number', $validated)
                ? (filled($validated['phone_number']) ? trim($validated['phone_number']) : null)
                : $officer->phone_number,
            'is_active' => $validated['is_active'] ?? $officer->is_active,
        ]);
        return response()->json([
            'success' => true,
            'message' => "Data Safety Officer {$officer->name} berhasil diperbarui.",
            'data' => $officer,
        ]);
    }

    public function deleteSafetyOfficer($id)
    {
        $officer = SafetyOfficer::findOrFail($id);
        $officer->delete();
        return response()->json([
            'success' => true,
            'message' => 'Data Safety Officer berhasil dihapus.',
        ]);
    }

    // --- WORKFLOW APPROVAL STAGES ---
    public function getWorkflowStages()
    {
        $stages = [
            [
                'step' => 1,
                'stage_code' => 'submission',
                'status_name' => 'Draft / Diajukan',
                'reviewer_role' => 'pemohon',
                'role_name' => 'Vendor / Kontraktor (Pemohon)',
                'sla_hours' => 0,
                'sla_label' => 'Maksimal H-3 Sebelum Pelaksanaan',
                'description' => 'Pengisian formulir 4 langkah: data pekerjaan, permit types & APD, daftar pekerja, dan analisis bahaya JSA.',
                'mandatory_items' => ['Nama Kontraktor & PJ', 'Tanggal & Jam Kerja', 'Checklist APD', 'Daftar Pekerja', 'Mitigasi JSA'],
                'badge_color' => 'blue',
            ],
            [
                'step' => 2,
                'stage_code' => 'pic_review',
                'status_name' => 'Menunggu PIC Widatra',
                'reviewer_role' => 'pic_vendor',
                'role_name' => 'PIC Widatra Internal (PT Widatra Bhakti)',
                'sla_hours' => 8,
                'sla_label' => '8 Jam Kerja',
                'description' => 'Verifikasi keabsahan SPK/kontrak kerja, kelayakan vendor rekanan, data pekerja, dan dokumen BPJS/asuransi aktif.',
                'mandatory_items' => ['Validasi Kontrak / SPK', 'Verifikasi Identitas Pekerja', 'Bukti Kepesertaan BPJS Ketenagakerjaan'],
                'badge_color' => 'indigo',
            ],
            [
                'step' => 3,
                'stage_code' => 'hse_review',
                'status_name' => 'Menunggu HSE',
                'reviewer_role' => 'hse',
                'role_name' => 'Safety Officer',
                'sla_hours' => 24,
                'sla_label' => '24 Jam Kerja',
                'description' => 'Pemeriksaan aspek keselamatan kerja: validasi potensi bahaya JSA, sertifikasi pekerja khusus (Welder/Scaffolder), kecukupan APD, dan safety induction.',
                'mandatory_items' => ['Validasi JSA & Pengendalian Bahaya', 'Kecukupan APD Standar', 'Sertifikasi Keahlian Khusus', 'Safety Induction Checklist'],
                'badge_color' => 'emerald',
            ],
            [
                'step' => 4,
                'stage_code' => 'ga_dept_review',
                'status_name' => 'Menunggu Dept Head HRD&GA',
                'reviewer_role' => 'ga_dept_head',
                'role_name' => 'HRD&GA Dept Head',
                'sla_hours' => 24,
                'sla_label' => '24 Jam Kerja',
                'description' => 'Validasi ketersediaan area kerja pabrik, izin akses fasilitas industri, serta koordinasi utilitas dan personil pengawas operasional.',
                'mandatory_items' => ['Kesesuaian Lokasi Pabrik', 'Izin Akses Pintu Gerbang', 'Koordinasi Pengawas Area'],
                'badge_color' => 'amber',
            ],
            [
                'step' => 5,
                'stage_code' => 'ga_div_final',
                'status_name' => 'Menunggu Head Division HRD&GA',
                'reviewer_role' => 'ga_div_head',
                'role_name' => 'HRD&GA Division Head',
                'sla_hours' => 24,
                'sla_label' => '24 Jam Kerja',
                'description' => 'Persetujuan eksekutif final (Final Sign-off) yang mengaktifkan status izin kerja secara resmi dan menerbitkan QR Code terenkripsi.',
                'mandatory_items' => ['Final Approval Sign-off', 'Penerbitan QR Code Digital', 'Notifikasi Resmi Terdistribusi'],
                'badge_color' => 'rose',
            ],
        ];

        $terminalStatuses = [
            ['code' => 'Disetujui', 'name' => 'Izin Kerja Disetujui (Aktif)', 'type' => 'active', 'description' => 'Permit aktif dan pekerjaan di lapangan diizinkan berjalan sesuai tanggal & jam kerja.'],
            ['code' => 'Ditolak', 'name' => 'Permohonan Ditolak', 'type' => 'rejected', 'description' => 'Izin kerja ditolak pada salah satu tahap verifikasi disertai alasan penolakan wajib.'],
            ['code' => 'Perpanjangan', 'name' => 'Pengajuan Perpanjangan Berfase', 'type' => 'extension', 'description' => 'Permohonan penambahan durasi kerja berfase (maksimal 6 hari kalender per lembar Izin Kerja).'],
            ['code' => 'Selesai', 'name' => 'Izin Kerja Ditutup / Selesai', 'type' => 'closed', 'description' => 'Pekerjaan fisik selesai, area telah dibersihkan (housekeeping), dan inspeksi akhir HSE terpenuhi.'],
            ['code' => 'Kadaluwarsa', 'name' => 'Masa Berlaku Habis', 'type' => 'expired', 'description' => 'Tanggal selesai permit telah terlewati otomatis tanpa perpanjangan.'],
        ];

        return response()->json([
            'success' => true,
            'data' => [
                'stages' => $stages,
                'terminal_statuses' => $terminalStatuses,
            ]
        ]);
    }

    // --- SYSTEM & POLICY SETTINGS ---
    public function getSettings(Request $request)
    {
        $group = $request->query('group');
        $query = SystemSetting::query();
        if ($group) {
            $query->where('group', $group);
        }
        $settings = $query->orderBy('id')->get();

        $settingsMap = [];
        foreach ($settings as $s) {
            $settingsMap[$s->key] = $s->type === 'number' && is_numeric($s->value) ? (int)$s->value : $s->value;
        }

        if (!isset($settingsMap['login_background_image'])) {
            $settingsMap['login_background_image'] = '/widatra-building.jpg';
        }
        if (!isset($settingsMap['company_logo'])) {
            $settingsMap['company_logo'] = '/logo-widatra.png';
        }
        if (!isset($settingsMap['company_name'])) {
            $settingsMap['company_name'] = 'PT WIDATRA BHAKTI';
        }

        return response()->json([
            'success' => true,
            'data' => [
                'list' => $settings,
                'map' => $settingsMap,
            ]
        ]);
    }

    public function updateSettings(Request $request)
    {
        $validated = $request->validate([
            'settings' => 'required|array',
            'settings.*.key' => 'required|string',
            'settings.*.value' => 'required',
        ]);

        foreach ($validated['settings'] as $item) {
            $setting = SystemSetting::where('key', $item['key'])->first();
            if ($setting) {
                if ($item['key'] === 'max_permit_duration_days' && (int)$item['value'] < 0) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Masa berlaku maksimal izin kerja tidak boleh bernilai negatif.'
                    ], 422);
                }
                if ($item['key'] === 'min_lead_time_days' && (int)$item['value'] < 0) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Lead time pengajuan izin tidak boleh bernilai negatif.'
                    ], 422);
                }
                if ($item['key'] === 'extension_window_days' && (int)$item['value'] < 1) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Jendela perpanjangan izin minimal 1 hari sebelum kedaluwarsa.'
                    ], 422);
                }
                if ($item['key'] === 'geofence_plant_radius_meters' && (int)$item['value'] < 1) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Radius pagar kawasan pabrik minimal 1 meter.'
                    ], 422);
                }
                if ($item['key'] === 'geofence_child_radius_meters' && (int)$item['value'] < 1) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Radius jangkauan scan alat minimal 1 meter.'
                    ], 422);
                }
                if ($item['key'] === 'login_background_image' || $item['key'] === 'company_logo' || $item['key'] === 'company_name') {
                    $user = $request->user();
                    if (!$user || !$user->role || $user->role->code !== 'admin') {
                        continue; // Skip non-admin
                    }
                }

                $setting->update(['value' => (string)$item['value']]);
            } else {
                if (in_array($item['key'], ['company_name', 'company_logo', 'login_background_image'])) {
                    $user = $request->user();
                    if ($user && $user->role && $user->role->code === 'admin') {
                        SystemSetting::create([
                            'key' => $item['key'],
                            'value' => (string)$item['value'],
                            'label' => $item['key'] === 'company_name' ? 'Nama / Teks Perusahaan' : ($item['key'] === 'company_logo' ? 'Logo Perusahaan' : 'Foto Showcase'),
                            'description' => 'Branding sistem PT Widatra Bhakti',
                            'group' => 'branding',
                            'type' => 'string',
                        ]);
                    }
                }
            }
        }

        $allSettings = SystemSetting::orderBy('id')->get();
        $settingsMap = [];
        foreach ($allSettings as $s) {
            $settingsMap[$s->key] = $s->type === 'number' && is_numeric($s->value) ? (int)$s->value : $s->value;
        }

        if (!isset($settingsMap['login_background_image'])) {
            $settingsMap['login_background_image'] = '/widatra-building.jpg';
        }
        if (!isset($settingsMap['company_logo'])) {
            $settingsMap['company_logo'] = '/logo-widatra.png';
        }
        if (!isset($settingsMap['company_name'])) {
            $settingsMap['company_name'] = 'PT WIDATRA BHAKTI';
        }

        $changedKeys = array_map(fn ($item) => $item['key'], $validated['settings']);
        ActivityLogger::record(
            $request->user(),
            'master_data',
            'update_settings',
            'Pengaturan Sistem & Geofence',
            'Memperbarui pengaturan sistem: ' . implode(', ', array_slice($changedKeys, 0, 5)) . (count($changedKeys) > 5 ? ' (+lainnya)' : '') . '.',
            ['metadata' => ['keys' => $changedKeys]]
        );

        return response()->json([
            'success' => true,
            'message' => 'Pengaturan sistem & geofence berhasil diperbarui.',
            'data' => [
                'list' => $allSettings,
                'map' => $settingsMap,
            ]
        ]);
    }

    // --- BRANDING & LOGIN SHOWCASE PHOTO (ADMIN ONLY) ---
    public function uploadLoginImage(Request $request)
    {
        $user = $request->user();
        $roleCode = $user && $user->role ? $user->role->code : null;
        if ($roleCode !== 'admin') {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator yang memiliki wewenang untuk mengganti foto login.',
            ], 403);
        }

        $request->validate([
            'image' => 'required|image|mimes:jpeg,png,jpg,webp|max:5120',
        ]);

        $file = $request->file('image');
        $fileName = 'login_showcase_' . time() . '.' . $file->getClientOriginalExtension();
        $path = $file->storeAs('branding', $fileName, 'public');
        $url = '/storage/' . $path;

        SystemSetting::updateOrCreate(
            ['key' => 'login_background_image'],
            [
                'value' => $url,
                'label' => 'Foto Showcase Halaman Login',
                'description' => 'Foto gedung atau fasilitas utama pada kartu sisi kanan halaman login sistem HSE PT Widatra Bhakti.',
                'unit' => 'URL / Path Foto',
                'group' => 'branding',
                'type' => 'string',
            ]
        );

        return response()->json([
            'success' => true,
            'message' => 'Foto showcase halaman login berhasil diperbarui.',
            'data' => [
                'login_background_image' => $url,
            ]
        ]);
    }

    public function resetLoginImage(Request $request)
    {
        $user = $request->user();
        $roleCode = $user && $user->role ? $user->role->code : null;
        if ($roleCode !== 'admin') {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator yang memiliki wewenang untuk mereset foto login.',
            ], 403);
        }

        $defaultUrl = '/widatra-building.jpg';
        SystemSetting::updateOrCreate(
            ['key' => 'login_background_image'],
            [
                'value' => $defaultUrl,
                'label' => 'Foto Showcase Halaman Login',
                'description' => 'Foto gedung atau fasilitas utama pada kartu sisi kanan halaman login sistem HSE PT Widatra Bhakti.',
                'unit' => 'URL / Path Foto',
                'group' => 'branding',
                'type' => 'string',
            ]
        );

        return response()->json([
            'success' => true,
            'message' => 'Foto showcase halaman login berhasil dikembalikan ke default standar pabrik.',
            'data' => [
                'login_background_image' => $defaultUrl,
            ]
        ]);
    }

    public function uploadCompanyLogo(Request $request)
    {
        $user = $request->user();
        $roleCode = $user && $user->role ? $user->role->code : null;
        if ($roleCode !== 'admin') {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator yang memiliki wewenang untuk mengganti logo perusahaan.',
            ], 403);
        }

        $request->validate([
            'image' => 'required|image|mimes:jpeg,png,jpg,webp,svg|max:3072',
        ]);

        $file = $request->file('image');
        $fileName = 'company_logo_' . time() . '.' . $file->getClientOriginalExtension();
        $path = $file->storeAs('branding', $fileName, 'public');
        $url = '/storage/' . $path;

        SystemSetting::updateOrCreate(
            ['key' => 'company_logo'],
            [
                'value' => $url,
                'label' => 'Logo Resmi Perusahaan',
                'description' => 'Logo resmi yang ditampilkan di samping nama perusahaan pada halaman login.',
                'unit' => 'URL / Path Logo',
                'group' => 'branding',
                'type' => 'string',
            ]
        );

        return response()->json([
            'success' => true,
            'message' => 'Logo resmi perusahaan berhasil diperbarui.',
            'data' => [
                'company_logo' => $url,
            ]
        ]);
    }

    public function resetCompanyLogo(Request $request)
    {
        $user = $request->user();
        $roleCode = $user && $user->role ? $user->role->code : null;
        if ($roleCode !== 'admin') {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator yang memiliki wewenang untuk mereset logo.',
            ], 403);
        }

        $defaultUrl = '/logo-widatra.png';
        SystemSetting::updateOrCreate(
            ['key' => 'company_logo'],
            [
                'value' => $defaultUrl,
                'label' => 'Logo Resmi Perusahaan',
                'description' => 'Logo resmi yang ditampilkan di samping nama perusahaan pada halaman login.',
                'unit' => 'URL / Path Logo',
                'group' => 'branding',
                'type' => 'string',
            ]
        );

        return response()->json([
            'success' => true,
            'message' => 'Logo resmi berhasil dikembalikan ke standar awal.',
            'data' => [
                'company_logo' => $defaultUrl,
            ]
        ]);
    }
}
