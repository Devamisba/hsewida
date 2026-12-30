<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FacilityRelocationHistory extends Model
{
    use HasFactory;

    protected $fillable = [
        'facility_id',
        'user_id',
        'moved_by_name',
        'from_location_name',
        'to_location_name',
        'from_area_zone',
        'to_area_zone',
        'from_latitude',
        'from_longitude',
        'to_latitude',
        'to_longitude',
        'reason',
        'moved_at',
    ];

    protected $casts = [
        'from_latitude' => 'float',
        'from_longitude' => 'float',
        'to_latitude' => 'float',
        'to_longitude' => 'float',
        'moved_at' => 'datetime:Y-m-d H:i:s',
        'created_at' => 'datetime:Y-m-d H:i:s',
        'updated_at' => 'datetime:Y-m-d H:i:s',
    ];

    public function facility(): BelongsTo
    {
        return $this->belongsTo(SafetyFacility::class, 'facility_id')->withTrashed();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
