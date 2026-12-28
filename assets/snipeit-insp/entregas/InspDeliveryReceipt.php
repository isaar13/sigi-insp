<?php
namespace App\Support;

/** Grouped and individual deliveries deliberately share one presentation. */
final class InspDeliveryReceipt
{
    public static function render(array $delivery,array $data=[]): string
    {
        $accessories=$delivery['accessory_items']??[];
        foreach ($delivery['accessory_kits']??[] as $tag=>$kit) {
            if (($kit['cable_label']??null)!==$tag || ($kit['charger_label']??null)!==$tag) throw new \RuntimeException('Accessory labels differ from tablet');
            foreach (['cable'=>'Cabo','charger'=>'Carregador'] as $key=>$name) $accessories[]=['asset_tag'=>$tag,'name'=>$name,'label'=>$kit[$key.'_label'],'qty'=>1];
        }
        $data['items']=$delivery['items'];
        $data['accessories']=$accessories;
        $data['reference']=$delivery['reference'];
        $data['assigned_to']=$delivery['recipient_name'];
        $data['email']=$delivery['recipient_email']??$data['email']??null;
        $data['employee_num']=$delivery['employee_num']??$data['employee_num']??null;
        $data['operator_name']=$delivery['operator_name']??null;
        $data['check_out_date']=$delivery['created_at'];
        $data['expected_checkin']=$delivery['expected_checkin']??null;
        $data['checkout_note']=$delivery['checkout_note']??null;
        return InspAcceptancePdf::render($data,$delivery['reference'].'.pdf');
    }
}
