<div class="insp-asset-filter-panel">
    <style>
        .insp-asset-filter-panel { position:relative; clear:both; margin:0 0 18px; }
        .insp-asset-groups { display:flex; flex-wrap:wrap; gap:10px; margin:0 0 12px; }
        .insp-asset-groups a { display:inline-flex; align-items:center; gap:16px; min-width:145px; max-width:100%; padding:13px 17px; border:1px solid var(--insp-line,#d7e2ec); border-radius:9px; background:var(--insp-surface,#fff); color:var(--insp-text,#203b52); font-weight:600; text-decoration:none; }
        .insp-asset-groups a:hover { border-color:#087fba; }
        .insp-asset-groups a.is-active { background:#153f60; border-color:#153f60; color:#fff; }
        .insp-asset-groups .insp-count { margin-left:auto; padding:2px 8px; background:#e7f2fa; border-radius:5px; color:#153f60; font-size:12px; }
        .insp-group-note { margin:0 0 20px; color:var(--insp-muted,#52647a); line-height:1.6; }
        @media(max-width:767px) { .insp-asset-groups a { flex:1 1 135px; min-width:0; } }
    </style>
    <div class="insp-asset-groups" role="navigation" aria-label="Categorias de equipamento">
        <a href="{{ route('hardware.index', array_merge($inspFilterParams, ['insp_group' => 'all'])) }}"
           class="{{ !$inspCategory && $inspGroup === 'all' ? 'is-active' : '' }}"
           @if (!$inspCategory && $inspGroup === 'all') aria-current="page" @endif>
            Todos os artigos
            <span class="insp-count">{{ $inspCounts['all'] }}</span>
        </a>
        @foreach ($inspCategories as $category)
            <a href="{{ route('hardware.index', array_merge($inspFilterParams, ['insp_category' => (int) $category->id])) }}"
               class="{{ $inspCategory && (int) $inspCategory->id === (int) $category->id ? 'is-active' : '' }}"
               @if ($inspCategory && (int) $inspCategory->id === (int) $category->id) aria-current="page" @endif>
                {{ $category->name }}
                <span class="insp-count">{{ $inspCategoryCounts[$category->id] ?? 0 }}</span>
            </a>
        @endforeach
    </div>
    <p class="insp-group-note">
        @if ($inspPendingCount > 0)
            {{ $inspPendingCount }} computadores aguardam o levantamento para distinguir secretária e portátil.
        @endif
        <a href="{{ route('hardware.index', array_merge($inspFilterParams, ['insp_group' => 'desktops'])) }}">Ver computadores de secretária confirmados ({{ $inspCounts['desktops'] }})</a>.
        @if ($inspGroup === 'laptops' && $inspCounts['laptops'] === 0)
            A categoria Portáteis está preparada; ainda não há equipamentos identificados com segurança nessa categoria.
        @endif
    </p>
</div>
