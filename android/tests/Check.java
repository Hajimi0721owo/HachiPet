package org.hachipet.preview;
public class Check{
 public static void main(String[] args){
    for(int w:new int[]{0,40,92,93,720,1080,2400}){
        for(int x=-500;x<3000;x++){
            int end=Math.max(0,w-92);
            int clamped=Logic.clamp(x,w,92);
            assert clamped>=0 && clamped<=end;
        }
    }
    for(int i=0;i<8;i++)assert Logic.allowed((i&1)>0,(i&2)>0,(i&4)>0)==(i==7);
    assert Logic.floor(2000,74,80,20)==1526;
    assert Logic.floor(2000,74,80,0)==1846;
    assert Logic.floor(2000,74,80,90)==126;
    assert Logic.floor(2000,74,80,1)==1846;
    for(int[] dim:new int[][]{{900,2000},{1080,2400},{1440,3200},{2000,900},{720,1280},{900,2000}}){
      for(int top:new int[]{0,48,104})for(int bottom:new int[]{0,40,136})for(int gap:new int[]{0,1,20,45,75,89,90,20,0}){
        int h=Logic.floor(dim[1],top,bottom,gap);
        assert h==Math.max(1,Math.min(dim[1]-bottom,dim[1]*(100-gap)/100)-top);
        assert top+h<=dim[1]-bottom;
        for(int center:new int[]{-100,10,h/2,h,h+400})for(int size:new int[]{84,120,200,420,1128}){
            int actual=Math.min(h,size);
            int hit=Logic.clamp(center-size/2,h,actual);
            int menu=Logic.menuY(center,size,8,actual,h);
            for(int start:new int[]{hit,menu}){
                assert start>=0&&start+actual<=h;
                if(dim[1]==2000&&gap>=20){
                    for(int x:new int[]{90,270,450,630,810})assert top+start+actual<=1600 && top+start+actual<1624 && top+start+actual<1748;
                }
            }
        }
      }
    }
    assert Logic.open(false,false,false,false,144)&&!Logic.open(true,false,false,false,144);
    assert !Logic.open(false,true,false,false,144)&&!Logic.open(false,false,true,false,144);
    assert !Logic.open(false,false,false,true,144)&&!Logic.open(false,false,false,false,500);
    assert Logic.MENU_MS==6000;
    assert Logic.alpha(0)==1 && Logic.alpha(50)==.5f && Logic.alpha(80)>=.2f;
    System.out.println("PASS floor, hit, menu, alpha");
    System.out.println("PASS hit window clamp + permission gate");
 }
}
