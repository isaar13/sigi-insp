@extends('layouts/default')

@php
    // Build category filters from the active Snipe-IT asset catalog.
    $inspCategories = \App\Models\Category::where('category_type', 'asset')
        ->whereNull('deleted_at')
        ->orderBy('name')
        ->get(['id', 'name']);
    $inspRawCategoryId = filter_var(request()->query('insp_category'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    $inspCategory = $inspRawCategoryId === false
        ? null
        : $inspCategories->first(fn ($category) => (int) $category->id === $inspRawCategoryId);
    $inspCategoryCounts = [];
    foreach ($inspCategories as $category) {
        $inspCategoryCounts[$category->id] = \App\Models\Asset::InCategory([(int) $category->id])->count();
    }
    $inspPendingId = \App\Models\Category::where('category_type', 'asset')->where('name', 'Computadores — tipo por confirmar')->value('id');
    $inspGroups = [
        'all' => ['label' => 'Todos os artigos', 'ids' => null],
        'tablets' => ['label' => 'Tablets', 'ids' => [3]],
        'computers' => ['label' => 'Computadores', 'ids' => array_values(array_filter([2, $inspPendingId]))],
        'laptops' => ['label' => 'Portáteis', 'ids' => [5]],
        'desktops' => ['label' => 'Computadores de secretária', 'ids' => [2]],
    ];
    $inspRawGroup = request()->query('insp_group');
    $inspGroup = is_string($inspRawGroup) && isset($inspGroups[$inspRawGroup]) ? $inspRawGroup : 'all';
    $inspCategoryIds = $inspCategory
        ? [(int) $inspCategory->id]
        : $inspGroups[$inspGroup]['ids'];
    $inspCounts = [];
    foreach ($inspGroups as $key => $group) {
        $inspCounts[$key] = $group['ids'] === null ? \App\Models\Asset::count() : \App\Models\Asset::InCategory($group['ids'])->count();
    }
    $inspPendingCount = $inspPendingId ? \App\Models\Asset::InCategory([$inspPendingId])->count() : 0;
    $inspFilterParams = array_filter(request()->only(['status_type', 'order_number', 'company_id', 'status_id', 'past_eol']), fn ($value) => is_scalar($value));
@endphp


@section('title0')

  @php
      $requestStatusType = request()->input('status_type');
      $requestOrderNumber = request()->input('order_number');
      $requestCompanyId = request()->input('company_id');
      $requestStatusTypeId = request()->input('status_id');
      $requestPastEol = request()->boolean('past_eol');
  @endphp

  @if ($inspCategory)
    {{ $inspCategory->name }}
  @elseif ($inspGroup !== 'all')
    {{ $inspGroups[$inspGroup]['label'] }}
  @else
  @if (is_scalar($requestCompanyId) && ($company instanceof \App\Models\Company))
    {{ $company->name }}
  @endif



  @if ($requestStatusType)
      @if ($requestStatusType=='Pending')
    {{ trans('general.pending') }}
      @elseif ($requestStatusType=='RTD')
    {{ trans('general.ready_to_deploy') }}
      @elseif ($requestStatusType=='Deployed')
    {{ trans('general.deployed') }}
      @elseif ($requestStatusType=='Undeployable')
    {{ trans('general.undeployable') }}
      @elseif ($requestStatusType=='Deployable')
    {{ trans('general.deployed') }}
      @elseif ($requestStatusType=='Requestable')
    {{ trans('admin/hardware/general.requestable') }}
      @elseif ($requestStatusType=='Archived')
    {{ trans('general.archived') }}
      @elseif ($requestStatusType=='Deleted')
    {{ ucfirst(trans('general.deleted')) }}
      @elseif ($requestStatusType=='byod')
    {{ strtoupper(trans('general.byod')) }}
  @endif
@else
{{ trans('general.all') }}
@endif
{{ trans('general.assets') }}

  @if (Request::has('order_number') && is_scalar($requestOrderNumber))
    : Order #{{ strval($requestOrderNumber) }}
  @endif
  @endif
@stop

{{-- Page title --}}
@section('title')
@yield('title0')  @parent
@stop


{{-- Page content --}}
@section('content')
<p id="insp-native-workflow-help">Para vários equipamentos, marque as caixas da lista e escolha <strong>Alocar</strong> ou <strong>Devolver</strong> no menu de ações. <a href="{{ route('insp.deliveries.index') }}">Consultar comprovativos</a></p>
    @include('partials.insp-asset-groups')
    <x-container>
        <x-box name="assets" sr_only_title>
            <x-table.assets
                :route="route('api.assets.index', array(
                    'category_id' => $inspCategoryIds,
                    'status_type' => is_scalar($requestStatusType) ? $requestStatusType : null,
                    'order_number' => is_scalar($requestOrderNumber) ? strval($requestOrderNumber) : null,
                    'company_id' => is_scalar($requestCompanyId) ? $requestCompanyId : null,
                    'status_id' => is_scalar($requestStatusTypeId) ? $requestStatusTypeId : null,
                    'past_eol' => $requestPastEol ? 1 : null,
                ))"
                :status_type="is_scalar($requestStatusType) ? $requestStatusType : null"
            />
        </x-box>
        <x-shiftclick/>
    </x-container>
@stop

@section('moar_scripts')
@include('partials.bootstrap-table')

@if (request()->routeIs('hardware.index'))
@php
    $inspPdfLogoPath = public_path('uploads/insp-pdf-logo.png');
    $inspPdfLogoData = is_file($inspPdfLogoPath) && is_readable($inspPdfLogoPath)
        ? 'data:image/png;base64,'.base64_encode((string) file_get_contents($inspPdfLogoPath))
        : null;
@endphp
<script nonce="{{ csrf_token() }}">
    $(function () {
        var $table = $('#assetsListingTable');
        if (!$table.length) {
            console.error('A tabela de equipamentos não foi encontrada para configurar o PDF INSP.');
            return;
        }

        var options = $table.bootstrapTable('getOptions');
        if (!options || !options.exportOptions) {
            console.error('As opções de exportação da tabela de equipamentos não estão disponíveis.');
            return;
        }

        var exportOptions = $.extend(true, {}, options.exportOptions);
        var logo = @json($inspPdfLogoData);
        var reportTitle = @json('Inventário de equipamentos · '.($inspCategory ? $inspCategory->name : $inspGroups[$inspGroup]['label']));
        var pdfDocument = null;

        exportOptions.jspdf = {
            orientation: 'l',
            unit: 'mm',
            format: 'a3',
            margins: { top: 25, right: 9, bottom: 15, left: 9 },
            onDocCreated: function (doc) {
                pdfDocument = doc;
            },
            autotable: {
                styles: {
                    font: 'DejaVuSans',
                    fontStyle: 'normal',
                    fontSize: 7,
                    cellPadding: 1.5,
                    lineColor: [215, 226, 236],
                    lineWidth: 0.15,
                    overflow: 'linebreak',
                    valign: 'middle'
                },
                headerStyles: {
                    fillColor: [21, 63, 96],
                    textColor: 255,
                    font: 'DejaVuSans',
                    fontStyle: 'bold',
                    fontSize: 7,
                    halign: 'left',
                    valign: 'middle'
                },
                alternateRowStyles: { fillColor: [242, 246, 249] },
                tableWidth: 'auto',
                beforePageContent: function () {
                    var doc = pdfDocument;
                    var pageWidth = doc.internal.pageSize.getWidth();
                    var titleX = 10;

                    if (logo) {
                        doc.addImage(logo, 'PNG', 10, 4, 25, 14.46);
                        titleX = 40;
                    }

                    doc.setFont('DejaVuSans', 'bold');
                    doc.setFontSize(11);
                    doc.setTextColor(21, 63, 96);
                    doc.text(reportTitle, titleX, 9);
                    doc.setFont('DejaVuSans', 'normal');
                    doc.setFontSize(7);
                    doc.setTextColor(82, 100, 122);
                    doc.text('Instituto Nacional de Saúde Pública · Cabo Verde', titleX, 14);
                    doc.text(
                        'Gerado em '+new Date().toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }),
                        pageWidth-9,
                        9,
                        { align: 'right' }
                    );
                    doc.setDrawColor(8, 127, 186);
                    doc.setLineWidth(0.35);
                    doc.line(9, 19, pageWidth-9, 19);
                },
                afterPageContent: function (data) {
                    var doc = pdfDocument;
                    var pageWidth = doc.internal.pageSize.getWidth();
                    var pageHeight = doc.internal.pageSize.getHeight();
                    doc.setDrawColor(215, 226, 236);
                    doc.line(9, pageHeight-11, pageWidth-9, pageHeight-11);
                    doc.setTextColor(82, 100, 122);
                    doc.text('Página '+data.pageCount, pageWidth-9, pageHeight-6, { align: 'right' });
                }
            }
        };

        $table.bootstrapTable('refreshOptions', { exportOptions: exportOptions });
    });
</script>
@endif

@stop
