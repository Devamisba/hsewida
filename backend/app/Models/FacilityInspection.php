<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class FacilityInspection extends Model
{
    use HasFactory;

    protected $fillable = [
        'facility_id',
        'inspector_id',
        'inspector_name',
        'pic_name',
        'inspection_date',
        'tipe_checklist',
        'checklist_results',
        'result_status',
        'inspection_stage',
        'verified_at',
        'verification_notes',
        'verification_status',
        'notes',
        'foto_bukti',
    ];

    protected $casts = [
        'inspection_date' => 'date:Y-m-d',
        'checklist_results' => 'array',
        'foto_bukti' => 'array',
        'verified_at' => 'datetime:Y-m-d H:i:s',
        'created_at' => 'datetime:Y-m-d H:i:s',
        'updated_at' => 'datetime:Y-m-d H:i:s',
    ];

    public function facility()
    {
        return $this->belongsTo(SafetyFacility::class, 'facility_id');
    }

    public function inspector()
    {
        return $this->belongsTo(User::class, 'inspector_id');
    }

    public function capas()
    {
        return $this->hasMany(InspectionCapa::class, 'inspection_id');
    }
}
