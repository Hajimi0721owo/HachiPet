package org.hachipet.preview;

final class Logic {
    static int clamp(int n,int extent,int size){
        return Math.max(0,Math.min(n,extent-size));
    }
    static int floor(int full,int top,int bottom,int gap){
        int y=Math.min(full-Math.max(0,bottom),full*(100-Math.max(0,Math.min(90,gap)))/100);
        return Math.max(1,y-Math.max(0,top));
    }
    static final int MENU_MS=6000;
    static boolean open(boolean wasOpen,boolean moved,boolean toy,boolean cancelled,long elapsed){
        return !wasOpen&&tap(moved,toy,cancelled,elapsed);
    }
    static int menuY(int center,int size,int pad,int height,int extent){
        return clamp(center-size/2-pad-height,extent,Math.min(height,extent));
    }
    static boolean tap(boolean moved,boolean toy,boolean cancelled,long elapsed){
        return !moved&&!toy&&!cancelled&&elapsed<450;
    }
    static float alpha(int transparency){return Math.max(.2f,Math.min(1f,1-transparency/100f));}
    static boolean allowed(boolean overlay,boolean notifications,boolean channel){
        return overlay && notifications && channel;
    }
}
