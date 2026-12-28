<?php
namespace App\Support;
use App\Models\Setting;
use Illuminate\Support\Facades\Storage;
use TCPDF;

final class InspReturnReceipt
{
    private static function text($v): string{return htmlspecialchars((string)$v,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
    public static function render(array $data,string $signature): string
    {
        $pdf=new InspReturnReceiptDocument('P','mm','A4',true,'UTF-8',false);$pdf->reference=$data['reference'];$settings=Setting::getSettings();$logo=$settings->acceptance_pdf_logo?:$settings->logo;if($logo&&Storage::disk('public')->exists($logo))$pdf->logoBytes=Storage::disk('public')->get($logo);
        $pdf->SetCreator('INSP · Gestão de Património');$pdf->SetAuthor('INSP');$pdf->SetTitle('Comprovativo de devolução · '.$data['reference']);$pdf->SetMargins(16,43,16);$pdf->SetAutoPageBreak(true,18);$pdf->SetFont('dejavusans','',8);$pdf->SetTextColor(32,59,82);$pdf->AddPage();
        $pdf->writeHTML('<b>Devolvido por:</b> '.self::text($data['signer_name']).'<br /><b>Recebido por:</b> '.self::text($data['operator_name']).'<br /><b>Data da devolução:</b> '.self::text(\Carbon\Carbon::parse($data['returned_at']??$data['created_at'])->format('d/m/Y H:i')).' · <b>Unidades recebidas:</b> '.array_sum(array_column($data['items'],'returned_qty')),true,false,true,false,'');$pdf->Ln(2);
        $html='<table cellpadding="3" cellspacing="0" width="100%"><thead><tr style="background-color:#eaf1f7;color:#153f60"><th width="16%"><b>Tipo</b></th><th width="39%"><b>Artigo / identificação</b></th><th width="9%"><b>Qtd.</b></th><th width="36%"><b>Estado na devolução</b></th></tr></thead><tbody>';
        foreach($data['items'] as $i=>$line){$label=InspReturn::CONDITIONS[$line['condition']];if($line['status_name'])$label.=' · '.$line['status_name'];$html.='<tr nobr="true" style="background-color:'.($i%2?'#f6f8fb':'#ffffff').'"><td width="16%">'.self::text(InspReturn::TYPES[$line['type']]).'</td><td width="39%"><b>'.self::text($line['name']).'</b>'.($line['tag']?'<br />'.self::text($line['tag']):'').'<br /><span style="font-size:7px">Alocação anterior: '.self::text($line['target']).'</span></td><td width="9%">'.$line['returned_qty'].'</td><td width="36%">'.self::text($label).'</td></tr>';}
        $pdf->writeHTML($html.'</tbody></table>',true,false,true,false,'');
        if($data['note'])$pdf->writeHTML('<b>Observações:</b> '.nl2br(self::text($data['note'])),true,false,true,false,'');
        if($data['outstanding_transfers']){$names=array_map(fn($row)=>$row['name'].' — '.$row['responsible'],$data['outstanding_transfers']);$pdf->writeHTML('<b>Acessórios não recebidos, que permanecem por devolver:</b><br />'.implode('<br />',array_map([self::class,'text'],$names)),true,false,true,false,'');}
        $pdf->Ln(3);$pdf->writeHTML('Confirmo a devolução dos artigos e quantidades acima discriminados, nos estados registados. Este documento refere-se apenas aos itens recebidos nesta devolução e mantém os comprovativos de entrega originais.',true,false,true,false,'');
        if($pdf->GetY()+43>279)$pdf->AddPage();$y=$pdf->GetY()+3;$pdf->SetFillColor(246,248,251);$pdf->RoundedRect(16,$y,82,25,2,'1111','F');$size=getimagesizefromstring($signature);$scale=min(60/$size[0],20/$size[1]);$w=$size[0]*$scale;$h=$size[1]*$scale;$pdf->Image('@'.$signature,16+(82-$w)/2,$y+(25-$h)/2,$w,$h);$pdf->SetDrawColor(106,131,153);$pdf->Line(16,$y+27,98,$y+27);$pdf->SetXY(16,$y+29);$pdf->SetFont('dejavusans','B',8);$pdf->Cell(82,5,'Assinatura de quem devolve',0,1,'C');$pdf->SetFont('dejavusans','',8);$pdf->Cell(82,5,$data['signer_name'],0,1,'C');
        $pdf->SetXY(108,$y+7);$pdf->writeHTMLCell(86,0,108,$y+7,'<b>Receção registada por TI</b><br />'.self::text($data['operator_name']).'<br />'.self::text(\Carbon\Carbon::parse($data['created_at'])->format('d/m/Y H:i')),0,1);
        return $pdf->Output($data['reference'].'.pdf','S');
    }
}
final class InspReturnReceiptDocument extends TCPDF
{
    public ?string $logoBytes=null;public string $reference='';
    public function Header(){if($this->logoBytes)$this->Image('@'.$this->logoBytes,16,12,30,0);$this->SetTextColor(21,63,96);$this->SetFont('dejavusans','B',14);$this->SetXY(52,12);$this->Cell(142,9,'Comprovativo de devolução',0,1);$this->SetFont('dejavusans','',7.6);$this->SetXY(52,23);$this->Cell(142,5,'INSP · Instituto Nacional de Saúde Pública · Cabo Verde',0,1);$this->SetFont('dejavusans','B',8);$this->SetXY(52,29);$this->Cell(142,5,$this->reference,0,1);$this->SetDrawColor(8,127,186);$this->SetLineWidth(.5);$this->Line(16,39,194,39);}
    public function Footer(){$this->SetY(-14);$this->SetDrawColor(215,226,236);$this->SetLineWidth(.2);$this->Line(16,$this->GetY(),194,$this->GetY());$this->SetFont('dejavusans','',7);$this->SetTextColor(82,100,122);$this->Cell(135,8,'INSP · Gestão de Património · Devolução de artigos',0,0);$this->Cell(43,8,'Página '.$this->getAliasNumPage().' / '.$this->getAliasNbPages(),0,0,'R');}
}
