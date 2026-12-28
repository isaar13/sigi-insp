<?php
\Illuminate\Support\Facades\Route::middleware(['auth'])->prefix('hardware/insp-entregas')->group(function(){
    \Illuminate\Support\Facades\Route::get('/',[\App\Http\Controllers\InspDeliveryController::class,'index'])->name('insp.deliveries.index');
    \Illuminate\Support\Facades\Route::get('aceitacoes/{id}/pdf',[\App\Http\Controllers\InspDeliveryController::class,'nativePdf'])->whereNumber('id')->name('insp.deliveries.native-pdf');
    \Illuminate\Support\Facades\Route::get('{id}',[\App\Http\Controllers\InspDeliveryController::class,'show'])->whereUuid('id')->name('insp.deliveries.show');
    \Illuminate\Support\Facades\Route::get('{id}/assinar',[\App\Http\Controllers\InspDeliveryController::class,'sign'])->whereUuid('id')->name('insp.deliveries.sign');
    \Illuminate\Support\Facades\Route::get('{id}/pdf',[\App\Http\Controllers\InspDeliveryController::class,'pdf'])->whereUuid('id')->name('insp.deliveries.pdf');
});

// Public capability URL from the receipt QR; signed, rate-limited and minimal data.
\Illuminate\Support\Facades\Route::match(['GET','POST'],'comprovativos/verificar/{id}',[\App\Http\Controllers\InspReceiptVerificationController::class,'show'])
    ->whereNumber('id')->middleware(['signed','throttle:20,1'])->name('insp.receipts.verify');
