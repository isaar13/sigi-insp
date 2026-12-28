<?php

namespace App\Support;

use App\Helpers\Helper;
use App\Models\Setting;
use Illuminate\Support\Facades\Storage;
use TCPDF;

/** Presentation only: signatures, acceptance records and stored PDFs stay intact. */
final class InspAcceptancePdf
{
    /** Snapshot only non-encrypted fields approved for documents, plus the requested IMEI. */
    public static function assetDetails(\App\Models\Asset $asset): array
    {
        $fields=[]; $imei='';
        foreach ($asset->model?->fieldset?->fields ?? [] as $field) {
            if ($field->field_encrypted) continue;
            $isImei=mb_strtolower(trim($field->name))==='imei';
            if (!$field->show_in_email && !$isImei) continue;
            $value=$asset->{$field->db_column};
            if ($value===null || $value==='') continue;
            if ($isImei) $imei=(string)$value;
            else $fields[]=['label'=>$field->name,'value'=>$value];
        }
        return ['imei'=>$imei,'custom_fields'=>$fields,'company'=>$asset->company?->name,
            'status'=>$asset->status?->name,'name'=>$asset->name];
    }

    public static function render(array $data, $filename): string
    {
        // This adapter is invoked only during native acceptance generation, never for stored signed PDFs.
        if (!isset($data['items'])) {
            $item=['tag'=>$data['item_tag']??'','name'=>$data['item_name']??'',
                'model'=>$data['item_model']??'','serial'=>$data['item_serial']??'',
                'status'=>$data['item_status']??'','company'=>$data['company_name']??'',
                'imei'=>$data['item_imei']??'', 'custom_fields'=>$data['custom_fields']??[], 'qty'=>$data['qty']??1];
            if (empty($data['preview']) && !empty($item['tag'])) {
                $asset=\App\Models\Asset::where('asset_tag',$item['tag'])->first();
                if ($asset) {
                    $extra=self::assetDetails($asset);
                    $item['imei']=$extra['imei'];
                    $item['custom_fields']=$extra['custom_fields'];
                    $data['expected_checkin']=$asset->expected_checkin;
                    foreach (\App\Models\AccessoryCheckout::where('assigned_type',\App\Models\Asset::class)->where('assigned_to',$asset->id)->get() as $checkout) {
                        if (($accessory=$checkout->accessory) && \App\Models\Company::isCurrentUserHasAccess($accessory)) $data['accessories'][]=['asset_tag'=>$item['tag'],'name'=>$accessory->name,'label'=>$accessory->model_number,'qty'=>1];
                    }
                }
            }
            $data['items']=[$item];
        }
        $logo = $data['logo'] ?? null;
        if (!$logo) {
            $settings = Setting::getSettings();
            $path = $settings?->acceptance_pdf_logo ?: $settings?->logo;
            if ($path && Storage::disk('public')->exists($path)) {
                $logo = base64_encode(Storage::disk('public')->get($path));
            }
        }

        $pdf = new InspAcceptancePdfDocument('P', 'mm', 'A4', true, 'UTF-8', false);
        $pdf->inspLogo = $logo ? base64_decode($logo, true) : null;
        $pdf->verificationUrl = (string)($data['verification_url'] ?? '');
        $pdf->assetTag = (string) ($data['reference'] ?? $data['item_tag'] ?? '');
        $pdf->SetCreator('INSP · Gestão de Património');
        $pdf->SetAuthor((string) ($data['assigned_to'] ?? ''));
        $pdf->SetTitle('INSP · Comprovativo de entrega'.($pdf->assetTag !== '' ? ' · '.$pdf->assetTag : ''));
        $pdf->SetSubject('Entrega e aceitação de equipamento');
        $pdf->SetKeywords('INSP, património, entrega, alocação, aceitação');
        $pdf->SetFontSubsetting(true);
        $pdf->SetMargins(16, 44, 16);
        $pdf->SetHeaderMargin(10);
        $pdf->SetFooterMargin(10);
        $pdf->SetAutoPageBreak(true, 20);
        $pdf->setRTL(false);
        $pdf->SetFont('dejavusans', '', 8.5);
        $pdf->SetTextColor(32, 59, 82);
        $pdf->AddPage();

        if (!empty($data['preview'])) {
            $pdf->SetFillColor(234, 241, 247);
            $pdf->SetFont('dejavusans', 'B', 8);
            $pdf->MultiCell(178, 8, (!empty($data['demonstration']) ? 'DEMONSTRAÇÃO · Dados fictícios · Sem validade como comprovativo' : 'PRÉVIA · ENTREGA PENDENTE DE ASSINATURA'), 0, 'L', true);
            $pdf->Ln(1);
        }

        $items=$data['items'];
        self::fields($pdf, [['Data da entrega',self::date($data['check_out_date']??null)],
            ['Quantidade de equipamentos',array_sum(array_map(fn($i)=>(int)($i['qty']??1),$items))]]);
        self::section($pdf, 'Destinatário');
        self::fields($pdf, [['Nome',$data['assigned_to']??null],['Correio eletrónico',$data['email']??null],
            ['Número de funcionário',$data['employee_num']??null],['Entrega registada por','Instituto Nacional de Saúde Pública Cabo Verde']]);
        self::section($pdf, 'Identificação dos equipamentos entregues');
        $html='<table cellpadding="3" cellspacing="0" width="100%"><thead><tr style="background-color:#eaf1f7"><th width="24%"><b>Etiqueta / Equipamento</b></th><th width="26%"><b>Modelo / Instituição</b></th><th width="29%"><b>N.º de série / IMEI</b></th><th width="21%"><b>Estado / Qtd.</b></th></tr></thead><tbody>';
        foreach ($items as $index=>$item) {
            $html.='<tr nobr="true" style="background-color:'.($index%2?'#f6f8fb':'#ffffff').'"><td width="24%"><b>'.self::text($item['tag']??'—').'</b><br />'.self::text($item['name']??'').'</td>'
                .'<td width="26%">'.self::text($item['model']??'—').'<br />'.self::text($item['company']??'—').'</td>'
                .'<td width="29%">Série: '.self::text(($item['serial']??'')?:'—').'<br />IMEI: '.self::text(($item['imei']??'')?:'—').'</td>'
                .'<td width="21%">'.self::text(($item['status']??'')?:'—').'<br />Quantidade: '.(int)($item['qty']??1).'</td></tr>';
            foreach ($item['custom_fields']??[] as $field) $html.='<tr nobr="true"><td colspan="4"><b>'.self::text($field['label']).':</b> '.self::text($field['value']).'</td></tr>';
        }
        $pdf->writeHTML($html.'</tbody></table>',true,false,true,false,'');
        self::section($pdf,'Acessórios entregues');
        if (empty($data['accessories'])) $pdf->writeHTML('Sem acessórios registados nesta entrega.',true,false,true,false,'');
        else {
            $html='<table cellpadding="3" width="100%"><thead><tr style="background-color:#eaf1f7"><th width="25%"><b>Equipamento</b></th><th width="40%"><b>Acessório</b></th><th width="25%"><b>Etiqueta</b></th><th width="10%"><b>Qtd.</b></th></tr></thead><tbody>';
            foreach ($data['accessories'] as $item) $html.='<tr nobr="true"><td width="25%">'.self::text($item['asset_tag']??'—').'</td><td width="40%">'.self::text($item['name']).'</td><td width="25%">'.self::text(($item['label']??'')?:'—').'</td><td width="10%">'.(int)($item['qty']??1).'</td></tr>';
            $pdf->writeHTML($html.'</tbody></table>',true,false,true,false,'');
        }
        self::section($pdf,'Declaração de receção');
        $pdf->writeHTML('Declaro que recebi e conferi os equipamentos e acessórios identificados neste comprovativo, para utilização no serviço do Instituto Nacional de Saúde Pública.',true,false,true,false,'');
        if (!empty($data['expected_checkin'])) self::fields($pdf,[['Devolução prevista',self::date($data['expected_checkin'])]]);
        if (!empty($data['checkout_note'])) self::fields($pdf,[['Notas da alocação',$data['checkout_note']]]);

        if (!empty($data['note'])) {
            self::section($pdf, 'Observações');
            $pdf->writeHTML(nl2br(self::text($data['note'])), true, false, true, false, '');
            $pdf->Ln(1);
        }

        if (trim((string) ($data['eula'] ?? '')) !== '') {
            self::section($pdf, 'Termos de aceitação');
            // Preserve the application's pre-rendered, sanitized EULA verbatim.
            $pdf->setRTL(Helper::hasRtl($data['eula']));
            $pdf->SetFont(Helper::isCjk($data['eula']) ? 'cid0cs' : 'dejavusans', '', 8.5);
            $pdf->writeHTML($data['eula'], true, false, true, false, '');
            $pdf->setRTL(false);
            $pdf->SetFont('dejavusans', '', 8.5);
            $pdf->SetTextColor(32, 59, 82);
            $pdf->Ln(1);
        }

        self::signature($pdf, $data);
        return $pdf->Output(is_string($filename) && $filename !== '' ? $filename : 'comprovativo-entrega.pdf', 'S');
    }

    private static function date($value): string
    {
        if (!$value) return '—';
        try {
            // Parse Brazilian/Portuguese day-first display dates explicitly.
            if (preg_match('~^\d{2}/\d{2}/\d{4}~',(string)$value)) return (string)$value;
            return \Carbon\Carbon::parse($value)->format('d/m/Y H:i');
        } catch (\Throwable $e) { return (string)$value; }
    }

    private static function text($value): string
    {
        return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    private static function section(TCPDF $pdf, string $title): void
    {
        if ($pdf->GetY() > 247) $pdf->AddPage();
        $pdf->Ln(1);
        $pdf->SetFont('dejavusans', 'B', 9.5);
        $pdf->SetTextColor(21, 63, 96);
        $pdf->Cell(178, 6, $title, 0, 1);
        $pdf->SetDrawColor(215, 226, 236);
        $pdf->SetLineWidth(0.2);
        $pdf->Line(16, $pdf->GetY(), 194, $pdf->GetY());
        $pdf->Ln(1);
        $pdf->SetFont('dejavusans', '', 8.5);
        $pdf->SetTextColor(32, 59, 82);
    }

    private static function fields(TCPDF $pdf, array $fields): void
    {
        $html = '<table cellpadding="2" cellspacing="0" width="100%">';
        foreach (array_chunk($fields, 2) as $row) {
            $html .= '<tr nobr="true">';
            foreach ($row as [$label, $value]) {
                $html .= '<td width="50%"><span style="font-size:7.5pt;color:#52647a;">'.self::text($label).'</span><br />'
                    .'<span style="font-size:8.5pt;color:#203b52;">'.self::text(($value !== null && $value !== '') ? $value : '—').'</span></td>';
            }
            if (count($row) === 1) $html .= '<td width="50%"></td>';
            $html .= '</tr>';
        }
        $pdf->writeHTML($html.'</table>', true, false, true, false, '');
    }

    private static function signature(TCPDF $pdf, array $data): void
    {
        $name=(string)($data['assigned_to']??'');
        $sender=(string)($data['sender_name']??'');
        $pdf->SetFont('dejavusans','',8);
        $nameHeight=max($pdf->getStringHeight(82,$name),$pdf->getStringHeight(82,$sender));
        $height=55+$nameHeight;
        if($pdf->GetY()+$height>277)$pdf->AddPage();
        self::section($pdf,'Aceitação do destinatário');
        $start=$pdf->GetY();$end=$start;
        foreach([[16,'signature','Assinatura de quem recebe',$name], [112,'sender_signature','Assinatura de quem entrega',$sender]] as [$x,$key,$label,$person]){
            $pdf->SetFillColor(246,248,251);
            $pdf->RoundedRect($x,$start+1,82,22,2,'1111','F');
            if(!empty($data[$key])){
                $image=base64_decode($data[$key],true);$size=$image!==false?@getimagesizefromstring($image):false;
                if(!$size||!$size[0]||!$size[1])throw new \RuntimeException('Invalid acceptance signature image');
                $scale=min(60/$size[0],17/$size[1]);$w=$size[0]*$scale;$h=$size[1]*$scale;
                $pdf->Image('@'.$image,$x+(82-$w)/2,$start+3+(18-$h)/2,$w,$h);
            } else {
                $pdf->SetXY($x+2,$start+8);$pdf->SetFont('dejavusans','',7);
                $pdf->Cell(78,6,'Assinatura por recolher',0,0,'C');
            }
            $pdf->SetDrawColor(106,131,153);$pdf->Line($x,$start+25,$x+82,$start+25);
            $pdf->SetXY($x,$start+26);$pdf->SetFont('dejavusans','B',8);$pdf->MultiCell(82,5,$label,0,'C');
            $pdf->SetX($x);$pdf->SetFont('dejavusans','',8);$pdf->MultiCell(82,5,$person!==''?$person:'—',0,'C');$end=max($end,$pdf->GetY());
        }
        $pdf->SetY($end+1);
        self::fields($pdf,[['Data da alocação',self::date($data['check_out_date']??null)],['Data da aceitação',self::date($data['accepted_date']??null)]]);
    }

}

final class InspAcceptancePdfDocument extends TCPDF
{
    public ?string $inspLogo = null;
    public string $assetTag = '';
    public string $verificationUrl = '';

    public function Header()
    {
        if ($this->inspLogo) $this->Image('@'.$this->inspLogo, 16, 13, 30, 0);
        $this->SetTextColor(21, 63, 96);
        $this->SetFont('dejavusans', 'B', 13);
        $this->SetXY(52, 12);
        $this->Cell(116, 9, 'Comprovativo de entrega', 0, 1);
        $this->SetFont('dejavusans', '', 7.8);
        $this->SetXY(52, 23);
        $this->Cell(116, 5, 'INSP · Instituto Nacional de Saúde Pública · Cabo Verde', 0, 1);
        if ($this->assetTag !== '') {
            $this->SetFont('dejavusans', 'B', 8);
            $this->SetXY(52, 29);
            $this->Cell(116, 5, $this->assetTag, 0, 1);
        }
        if($this->verificationUrl!==''){
            $this->write2DBarcode($this->verificationUrl,'QRCODE,M',172,11,22,22,['border'=>false,'padding'=>1,'fgcolor'=>[21,63,96],'bgcolor'=>[255,255,255]],'N');
            $this->SetXY(169,33);$this->SetFont('dejavusans','',5.5);
            $this->Cell(25,4,'Validar autenticidade',0,0,'C',false,$this->verificationUrl);
        }
        $this->SetDrawColor(8, 127, 186);
        $this->SetLineWidth(0.5);
        $this->Line(16, 39, 194, 39);
    }

    public function Footer()
    {
        $this->SetY(-15);
        $this->SetDrawColor(215, 226, 236);
        $this->SetLineWidth(0.2);
        $this->Line(16, $this->GetY(), 194, $this->GetY());
        $this->SetFont('dejavusans', '', 7);
        $this->SetTextColor(82, 100, 122);
        $this->Cell(135, 8, 'INSP · Gestão de Património', 0, 0);
        $this->Cell(43, 8, 'Página '.$this->getAliasNumPage().' / '.$this->getAliasNbPages(), 0, 0, 'R');
    }
}
