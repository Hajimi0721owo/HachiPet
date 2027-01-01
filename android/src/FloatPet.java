package org.hachipet.preview;

import android.app.*;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.*;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.Toast;

public final class FloatPet extends Service {
    static final String CHANNEL="floating";
    static FloatPet running;
    WindowManager wm;
    WindowManager.LayoutParams params;
    Pet pet;

    boolean watching;
    final Handler handler=new Handler(Looper.getMainLooper());
    final AppOpsManager.OnOpChangedListener observer=(op,pkg)->{
        handler.post(()->{
            if(running==this && !allowed(this))stopSelf();
        });
    };

    static boolean allowed(Context c){
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        NotificationChannel ch=nm.getNotificationChannel(CHANNEL);
        return Logic.allowed(Settings.canDrawOverlays(c),nm.areNotificationsEnabled(),
                ch==null || ch.getImportance()!=NotificationManager.IMPORTANCE_NONE);
    }
    static void close(Context c){
        c.stopService(new Intent(c,FloatPet.class));
    }
    @Override public IBinder onBind(Intent i){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int id){
        if(intent==null || "stop".equals(intent.getAction())){
            stopSelf();
            return START_NOT_STICKY;
        }
        try{
            NotificationManager nm=getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL,"桌宠悬浮",NotificationManager.IMPORTANCE_LOW));
            if(!allowed(this))throw new SecurityException();
            PendingIntent home=PendingIntent.getActivity(this,0,new Intent(this,Home.class),PendingIntent.FLAG_IMMUTABLE);
            PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,FloatPet.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
            Notification n=new Notification.Builder(this,CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_view).setContentTitle("哈基米正在陪你")
                .setContentText("点此返回设置 · 轻点桌宠打开菜单").setContentIntent(home)
                .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false)
                .addAction(new Notification.Action.Builder(null,"停止悬浮",stop).build()).build();
            startForeground(7,n);
            if(pet==null){
                Context window=this;
                if(Build.VERSION.SDK_INT>=30){
                    Display display=getSystemService(android.hardware.display.DisplayManager.class)
                            .getDisplay(Display.DEFAULT_DISPLAY);
                    window=createDisplayContext(display).createWindowContext(
                            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,null);
                }
                wm=window.getSystemService(WindowManager.class);
                params=new WindowManager.LayoutParams(1,1,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                        PixelFormat.TRANSLUCENT);
                params.gravity=Gravity.TOP|Gravity.LEFT;

                params.flags|=WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                    | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED;
                // Only the mesh crop is a window; never an opaque full-display overlay.
                params.alpha=Logic.alpha(getSharedPreferences("pet",0).getInt("fade",0));
                if(Build.VERSION.SDK_INT>=30)params.setFitInsetsTypes(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                pet=new Pet(window,wm);
                if(!pet.available()){stopSelf();return START_NOT_STICKY;}
                pet.viewport(viewport());
                params.x=0;params.y=pet.cap-1;
                pet.setOnApplyWindowInsetsListener((v,i)->{handler.post(this::fit);return i;});
                wm.addView(pet,params);
                pet.post(this::fit);handler.post(heartbeat);
                getSystemService(AppOpsManager.class).startWatchingMode(AppOpsManager.OPSTR_SYSTEM_ALERT_WINDOW,getPackageName(),observer);
                watching=true;
                running=this;
                Home.refresh();
            }
        }catch(RuntimeException e){
            Toast.makeText(this,"无法悬浮，仍可在应用内玩",Toast.LENGTH_SHORT).show();
            stopSelf();
        }
        return START_NOT_STICKY;
    }
    final Runnable heartbeat=new Runnable(){
        public void run(){
            if(running!=FloatPet.this||pet==null)return;
            if(getSystemService(PowerManager.class).isInteractive())pet.js("if(typeof pulse==='function')pulse()");
            handler.postDelayed(this,750);
        }
    };
    Point viewport(){
        Point p=new Point();
        wm.getDefaultDisplay().getRealSize(p);
        int top=0,bottom=0;
        if(Build.VERSION.SDK_INT>=30){
            WindowMetrics m=wm.getCurrentWindowMetrics();
            Insets i=m.getWindowInsets().getInsetsIgnoringVisibility(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            top=i.top;bottom=i.bottom;
            Insets gestures=m.getWindowInsets().getInsets(WindowInsets.Type.mandatorySystemGestures());
            bottom=Math.max(bottom,gestures.bottom);
            p.x=Math.max(1,m.getBounds().width()-i.left-i.right);
            p.y=m.getBounds().height();
        }else{
            int id=getResources().getIdentifier("status_bar_height","dimen","android");
            top=id>0?getResources().getDimensionPixelSize(id):Math.round(40*getResources().getDisplayMetrics().density);
            android.util.DisplayMetrics d=new android.util.DisplayMetrics();
            wm.getDefaultDisplay().getMetrics(d);
            p.x=d.widthPixels;
            bottom=Math.max(0,p.y-d.heightPixels-top);
            WindowInsets in=pet.getRootWindowInsets();
            if(in!=null){
                top=Math.max(top,in.getSystemWindowInsetTop());
                bottom=Math.max(bottom,in.getSystemWindowInsetBottom());
                if(Build.VERSION.SDK_INT>=29)bottom=Math.max(bottom,in.getMandatorySystemGestureInsets().bottom);
            }
        }
        p.y=Logic.floor(p.y,top,bottom,getSharedPreferences("pet",0).getInt("gap",0));
        return p;
    }
    void crop(int x,int y,int w,int h){
        if(running!=this||pet==null)return;
        float alpha=Logic.alpha(pet.prefs.getInt("fade",0));
        if(x==params.x&&y==params.y&&w==params.width&&h==params.height&&params.alpha==alpha)return;
        params.x=x;params.y=y;params.width=w;params.height=h;params.alpha=alpha;
        pet.offset(x,y);
        try{wm.updateViewLayout(pet,params);}catch(RuntimeException e){stopSelf();}
    }
    void fit(){
        if(running!=this||pet==null)return;
        try{
            pet.viewport(viewport());
            pet.layoutHits();
            crop(params.x,params.y,params.width,params.height);
        }catch(RuntimeException e){stopSelf();}
    }
    @Override public void onConfigurationChanged(Configuration config){
        super.onConfigurationChanged(config);
        if(pet!=null){pet.cancelGesture();pet.hidePanel();fit();handler.post(this::fit);}
    }
    @Override public void onDestroy(){
        if(watching)getSystemService(AppOpsManager.class).stopWatchingMode(observer);
        handler.removeCallbacksAndMessages(null);
        if(pet!=null)pet.dispose();
        if(pet!=null && pet.isAttachedToWindow()){
            try{wm.removeViewImmediate(pet);}catch(RuntimeException ignored){}
        }
        running=null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        Home.refresh();
        super.onDestroy();
    }
}
