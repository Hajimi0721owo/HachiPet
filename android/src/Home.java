package org.hachipet.preview;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.lang.ref.WeakReference;

public final class Home extends Activity {
    static WeakReference<Home> active=new WeakReference<>(null);
    final int ink=0xff233d40,green=0xff17685d,cream=0xfffaf8f2;
    Pet pet;
    Button toggle,fish;
    TextView status;
    SharedPreferences prefs;
    SharedPreferences.OnSharedPreferenceChangeListener gapListener;
    LinearLayout page;
    FrameLayout stage;
    boolean pending;
    int dp(int v){return Math.round(v*getResources().getDisplayMetrics().density);}
    GradientDrawable bg(int color,int radius){
        GradientDrawable d=new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radius));
        return d;
    }
    TextView text(String s,int sp){
        TextView t=new TextView(this);
        t.setText(s); t.setTextSize(sp); t.setTextColor(ink);
        t.setPadding(0,dp(6),0,dp(6));
        page.addView(t);
        return t;
    }
    LinearLayout row(){
        LinearLayout r=new LinearLayout(this);
        page.addView(r);
        return r;
    }
    Button button(LinearLayout r,String s,boolean primary,Runnable action){
        Button b=new Button(this);
        b.setText(s); b.setTextSize(15); b.setMinWidth(0);
        b.setTextColor(primary?Color.WHITE:green);
        b.setBackground(new android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(0x30000000),bg(primary?green:0xffe4efea,15),null));
        b.setOnClickListener(v->action.run());
        LinearLayout.LayoutParams l=new LinearLayout.LayoutParams(0,-2,1);
        l.setMargins(dp(3),dp(5),dp(3),dp(5));
        r.addView(b,l);
        return b;
    }
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        prefs=getSharedPreferences("pet",0);
        ScrollView scroll=new ScrollView(this);
        scroll.setBackgroundColor(cream);
        scroll.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),
                         i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i;
        });
        page=new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(20),dp(18),dp(20),dp(24));
        scroll.addView(page);
        text("哈基米桌宠",28).setTypeface(Typeface.DEFAULT_BOLD);
        status=text("",15);
        stage=new FrameLayout(this);
        stage.setBackground(bg(0xffffebcf,26));
        page.addView(stage,new LinearLayout.LayoutParams(-1,dp(352)));
        pet=new Pet(this);
        stage.addView(pet,new FrameLayout.LayoutParams(-1,-1));
        text(has("anime")?"轻点桌宠打开菜单 · 向上拎起后可左右摆动":"自有图片支持轻点菜单和横向拖动",14);
        LinearLayout skins=row();
        if(has("anime"))button(skins,"原版",false,()->choose(0));
        if(has("tang"))button(skins,"糖猫",false,()->choose(1));
        fish=button(skins,"逗猫棒",false,()->{
            if(FloatPet.running!=null)FloatPet.running.pet.command("fish");
            else pet.command("fish");
        });
        toggle=button(row(),"开启悬浮",true,()->{
            if(FloatPet.running!=null)FloatPet.close(this);
            else enable();
        });
        text("悬浮需要通知和「显示在其他应用上层」权限。可从通知停止，拒绝授权仍能在这里玩。",14);
        if(!has("anime"))text("未附皮肤。请在下方导入自有图片，或按说明使用已授权的皮肤重新构建。",14);
        text("底部留白可调至 90%。高留白时可在此调回。",13);
        SeekBar heightControl=new SeekBar(this);
        heightControl.setMax(90);heightControl.setProgress(prefs.getInt("gap",0));
        TextView gapLabel=text("底部留白 "+heightControl.getProgress()+"%",14);
        heightControl.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar v){}
            public void onStopTrackingTouch(SeekBar v){}
            public void onProgressChanged(SeekBar v,int n,boolean user){
                gapLabel.setText("底部留白 "+n+"%");
                if(!user)return;
                prefs.edit().putInt("gap",n).apply();pet.applySettings();
                if(FloatPet.running!=null)FloatPet.running.pet.applySettings();
            }
        });
        page.addView(heightControl,new LinearLayout.LayoutParams(-1,dp(48)));
        gapListener=(p,key)->{if("gap".equals(key))heightControl.setProgress(p.getInt(key,0));};
        prefs.registerOnSharedPreferenceChangeListener(gapListener);
        LinearLayout packs=row();
        if(has("human"))button(packs,"人形皮肤",false,()->choose(3));
        button(row(),"恢复可见度和底部留白",false,()->{
            prefs.edit().remove("gap").remove("fade").apply();
            pet.applySettings();
            if(FloatPet.running!=null)FloatPet.running.pet.applySettings();
        });
        LinearLayout more=row();
        button(more,"导入自有图片",false,this::pick);
        button(more,"退出桌宠",false,()->{FloatPet.close(this);finishAndRemoveTask();});
        button(row(),"素材署名与许可",false,this::credits);
        setContentView(scroll);
    }
    boolean has(String id){return Pet.has(this,id);}
    static void refresh(){
        Home a=active.get();
        if(a==null)return;
        boolean floating=FloatPet.running!=null;
        a.stage.setVisibility(floating?View.GONE:View.VISIBLE);
        a.pet.pauseScene(floating);
        a.toggle.setText(floating?"收起悬浮":"开启悬浮");
        a.status.setText((floating?"悬浮中":"应用内")+"   /   "+new String[]{"原版","糖猫玩偶","自有静态图","人形"}[a.pet.skin]+"   /   "+"离线静音");
        a.toggle.setEnabled(floating||a.pet.available());
        a.fish.setEnabled(a.pet.skin!=2);
        a.fish.setAlpha(a.pet.skin==2?.4f:1f);
    }
    @Override protected void onResume(){
        super.onResume();
        active=new WeakReference<>(this);
        pet.pauseScene(false);
        if(pet.skin!=pet.selected())pet.reload();
        if(FloatPet.running!=null && !FloatPet.allowed(this))FloatPet.close(this);
        refresh();
        if(pending){
            pending=false;
            if(FloatPet.allowed(this))startPet();
            else toast("未授权，继续使用应用内模式");
        }
    }
    @Override protected void onPause(){
        pet.pauseScene(true);
        active.clear();
        super.onPause();
    }
    @Override protected void onDestroy(){prefs.unregisterOnSharedPreferenceChangeListener(gapListener);pet.dispose();super.onDestroy();}
    void toast(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}
    void startPet(){
        try{startForegroundService(new Intent(this,FloatPet.class));}
        catch(RuntimeException e){toast("系统未允许启动，请使用应用内模式");}
    }
    void enable(){
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PackageManager.PERMISSION_GRANTED){
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},11);
            return;
        }
        try{
            if(!Settings.canDrawOverlays(this)){
                pending=true;
                startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));
            }else if(!FloatPet.allowed(this)){
                startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));
            }else startPet();
        }catch(RuntimeException e){pending=false;toast("请在系统设置中检查悬浮和通知权限");}
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] results){
        super.onRequestPermissionsResult(code,names,results);
        if(code==11 && results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED)enable();
        else toast("继续应用内模式。如需悬浮，请在设置中允许通知");
    }
    void choose(int skin){
        prefs.edit().putInt("skin",skin).apply();
        pet.reload();
        if(FloatPet.running!=null)FloatPet.running.pet.reload();
        refresh();
    }
    void pick(){
        try{
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/*").putExtra(Intent.EXTRA_LOCAL_ONLY,true),12);
        }catch(RuntimeException e){toast("找不到系统文件选择器");}
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code!=12 || result!=RESULT_OK || data==null)return;
        Uri uri=data.getData();
        if(uri==null || !"content".equals(uri.getScheme()))return;
        new Thread(()->{
            try(InputStream in=getContentResolver().openInputStream(uri)){
                ByteArrayOutputStream out=new ByteArrayOutputStream();
                byte[] buf=new byte[8192];
                int count;
                while((count=in.read(buf))>0){
                    if(out.size()+count>8388608)throw new IOException();
                    out.write(buf,0,count);
                }
                byte[] bytes=out.toByteArray();
                BitmapFactory.Options o=new BitmapFactory.Options();
                o.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(bytes,0,bytes.length,o);
                int max=Math.max(o.outHeight,o.outWidth);
                if(max<=0 || max>8192)throw new IOException();
                o.inJustDecodeBounds=false;
                o.inSampleSize=1;
                while(max/o.inSampleSize>512)o.inSampleSize*=2;
                Bitmap b=BitmapFactory.decodeByteArray(bytes,0,bytes.length,o);
                if(b==null)throw new IOException();
                File tmp=new File(getFilesDir(),"pending.png");
                try(FileOutputStream f=new FileOutputStream(tmp)){
                    if(!b.compress(Bitmap.CompressFormat.PNG,100,f))throw new IOException();
                }
                if(!tmp.renameTo(new File(getFilesDir(),"pet.png")))throw new IOException();
                runOnUiThread(()->{if(!isDestroyed())choose(2);});
            }catch(Exception e){runOnUiThread(()->toast("请选择本地图片，最多 8 MB、最长边 8192 像素"));}
        }).start();
    }
    void credits(){
        String[] files={"ARTWORK_LICENSE.md","LICENSES/CC-BY-NC-SA-4.0.txt","LICENSE","NOTICE.md","VOICE_LICENSE.md"};
        new AlertDialog.Builder(this).setTitle("HachiPet · 署名与许可").setItems(files,(d,n)->{
            try(BufferedReader r=new BufferedReader(new InputStreamReader(getAssets().open(files[n]),"UTF-8"))){
                StringBuilder s=new StringBuilder();
                String line;
                while((line=r.readLine())!=null)s.append(line).append('\n');
                new AlertDialog.Builder(this).setMessage(s).setPositiveButton("关闭",null).show();
            }catch(IOException e){toast("无法打开文件");}
        }).show();
    }
}
