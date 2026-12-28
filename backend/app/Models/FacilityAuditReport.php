<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FacilityAuditReport extends Model
{
    use HasFactory;

    protected $fillable = [
        'report_month',
        'category',
        'area_zone',
        'filter_key',
        'filter_scope',
        'status',
        'snapshot_data',
        'summary_stats',
        'submitted_by',
        'submitted_by_name',
        'submitted_at',
        'submit_notes',
        'safety_officer_id',
        'safety_officer_name',
        'safety_officer_approved_at',
        'safety_officer_notes',
        'section_head_id',
        'section_head_name',
        'section_head_approved_at',
        'section_head_notes',
        'rejected_by',
        'rejected_by_name',
        'rejected_stage',
        'rejected_at',
        'reject_reason',
    ];

    protected $casts = [
        'filter_scope' => 'array',
        'snapshot_data' => 'array',
        'summary_stats' => 'array',
        'submitted_at' => 'datetime:Y-m-d H:i:s',
        'safety_officer_approved_at' => 'datetime:Y-m-d H:i:s',
        'section_head_approved_at' => 'datetime:Y-m-d H:i:s',
        'rejected_at' => 'datetime:Y-m-d H:i:s',
    ];

    public function submitter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'submitted_by');
    }

    public function safetyOfficer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'safety_officer_id');
    }

    public function sectionHead(): BelongsTo
    {
        return $this->belongsTo(User::class, 'section_head_id');
    }

    public function rejector(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rejected_by');
    }
}
