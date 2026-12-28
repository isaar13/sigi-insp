<?php
\Illuminate\Support\Facades\Route::get('hardware/insp-return-preview',[\App\Http\Controllers\InspReturnController::class,'nativePreview'])->middleware(['auth'])->name('insp.returns.native-preview');
\Illuminate\Support\Facades\Route::middleware(['auth'])->prefix('hardware/insp-devolucoes')->group(function(){
    \Illuminate\Support\Facades\Route::get('/',[\App\Http\Controllers\InspReturnController::class,'index'])->name('insp.returns.index');
    \Illuminate\Support\Facades\Route::post('/',[\App\Http\Controllers\InspReturnController::class,'store'])->name('insp.returns.store');
    \Illuminate\Support\Facades\Route::get('{id}',[\App\Http\Controllers\InspReturnController::class,'show'])->whereUuid('id')->name('insp.returns.show');
    \Illuminate\Support\Facades\Route::get('{id}/pdf',[\App\Http\Controllers\InspReturnController::class,'pdf'])->whereUuid('id')->name('insp.returns.pdf');
});
