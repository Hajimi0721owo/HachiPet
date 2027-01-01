package org.hachipet.preview;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.*;
import java.io.*;

final class Pet extends FrameLayout {
    final WebView web;
    final WindowManager wm;
    final SharedPreferences prefs;
    final View cat,fish;
    final View[] soap=new View[3];
    int cap=Integer.MAX_VALUE,virtualWidth=1,leftCrop,topCrop;
    final ImageView fishArt;
    Bitmap plush;
    int worldW(){return wm==null?getWidth():virtualWidth;}
    int worldH(){return wm==null?getHeight():cap;}
    void viewport(Point size){
        if(virtualWidth==size.x&&cap==size.y)return;
        cancelGesture();
        virtualWidth=Math.max(1,size.x);cap=Math.max(1,size.y);
        requestLayout();
        if(ready)js("if(typeof report!=='undefined'){report='';wake()}");
    }
    void offset(int left,int top){
        leftCrop=left;topCrop=top;
        web.setTranslationX(-left);web.setTranslationY(-top);
    }
    @Override protected void onMeasure(int w,int h){
        if(wm==null||web==null){super.onMeasure(w,h);return;}
        setMeasuredDimension(MeasureSpec.getSize(w),MeasureSpec.getSize(h));
        web.measure(MeasureSpec.makeMeasureSpec(virtualWidth,MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(cap,MeasureSpec.EXACTLY));
    }
    int[] origin(){
        int[] p=new int[2];web.getLocationOnScreen(p);return p;
    }
    void drawFish(){
        if(wm==null||box.length<32)return;
        if(box[6]<=0){remove(fishArt);return;}
        if(plush==null)try(InputStream in=getContext().getAssets().open((skin==1?"tang":skin==3?"human":"anime")+"/toy_fish.png")){
            BitmapFactory.Options opts=new BitmapFactory.Options();opts.inSampleSize=2;
            plush=BitmapFactory.decodeStream(in,null,opts);fishArt.setImageBitmap(plush);
        }catch(IOException e){return;}
        if(plush==null)return;
        int l=worldW(),t=worldH(),r=0,b=0;
        for(int i=24;i<32;i+=2){
            l=Math.min(l,box[i]);r=Math.max(r,box[i]);t=Math.min(t,box[i+1]);b=Math.max(b,box[i+1]);
        }
        l=Math.max(0,l);t=Math.max(0,t);r=Math.min(r,worldW());b=Math.min(b,worldH());
        Matrix matrix=new Matrix();
        matrix.setPolyToPoly(new float[]{0,0,plush.getWidth(),0,0,plush.getHeight()},0,
            new float[]{box[24]-l,box[25]-t,box[26]-l,box[27]-t,box[28]-l,box[29]-t},0,3);
        fishArt.setImageMatrix(matrix);
        place(fishArt,l,t,r-l,b-t);
    }

    boolean moved,wasOpen,adjusting;
    float x0,y0;
    final Runnable dismiss=()->{if(!adjusting)hidePanel();};
    void schedule(){removeCallbacks(dismiss);if(panel!=null&&!adjusting)postDelayed(dismiss,Logic.MENU_MS);}
    void cancelGesture(){captured=null;js("input(3,false,0,0)");}
    void applySettings(){
        if(wm==null)web.setAlpha(Logic.alpha(prefs.getInt("fade",0)));
        if(wm!=null){if(FloatPet.running!=null)FloatPet.running.fit();}
        else if(getParent()!=null){
            FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)getLayoutParams();
            int height=((View)getParent()).getHeight();
            if(height>0){p.height=Logic.floor(height,0,0,prefs.getInt("gap",0));setLayoutParams(p);}
        }
    }
    final Map<View,WindowManager.LayoutParams> layers=new LinkedHashMap<>();
    int skin;
    int[] box;
    boolean alive=true,ready,paused;
    View panel,captured;
    String pending;
    int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    Pet(Context c){this(c,null);}
    Pet(Context c,WindowManager windows){
        super(c);
        wm=windows;
        prefs=c.getSharedPreferences("pet",0);
        skin=selected();
        web=new WebView(c);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setBlockNetworkLoads(true);
        web.getSettings().setJavaScriptEnabled(true);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            @Override public boolean onRenderProcessGone(WebView w,RenderProcessGoneDetail d){
                if(wm!=null)FloatPet.close(c);
                else {dispose();Toast.makeText(c,"请重新打开桌宠",Toast.LENGTH_SHORT).show();}
                return true;
            }
        });
        addView(web,new LayoutParams(-1,-1,Gravity.TOP|Gravity.LEFT));
        fishArt=new ImageView(c);fishArt.setScaleType(ImageView.ScaleType.MATRIX);
        cat=target(false);fish=target(true);
        for(int i=0;i<soap.length;i++){
            View bubble=soap[i]=new View(c);
            bubble.setOnTouchListener((v,e)->{
                if(e.getActionMasked()==0){
                    int[] origin=origin();
                    js("burst("+(e.getRawX()-origin[0])/Math.max(1,worldW())+","+(e.getRawY()-origin[1])/Math.max(1,worldH())+")");
                }
                return true;
            });
        }
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        post(this::applySettings);
        web.addJavascriptInterface(new Object(){
            @JavascriptInterface public boolean overlay(){return wm!=null;}
            @JavascriptInterface public String skins(){
                try(BufferedReader reader=new BufferedReader(new InputStreamReader(c.getAssets().open("skins.json"),"UTF-8"))){
                    return reader.readLine();
                }catch(IOException e){return "[]";}
            }
            @JavascriptInterface public String picture(String name){
                if(!name.matches("(human|anime|tang)/[a-z_]+[.]png"))return "";
                try(InputStream in=c.getAssets().open(name)){
                    ByteArrayOutputStream out=new ByteArrayOutputStream();
                    byte[] buf=new byte[16384];int n;
                    while((n=in.read(buf))>0)out.write(buf,0,n);
                    return "data:image/png;base64,"+android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP);
                }catch(IOException e){return "";}
            }
            @JavascriptInterface public void ready(){post(()->{
                if(!alive)return;
                ready=true;reload();
                if(pending!=null){command(pending);pending=null;}
                pauseScene(paused);
            });}
            @JavascriptInterface public void hits(String s){post(()->{
                if(!alive)return;
                String[] a=s.split(",");
                if(a.length!=32)return;
                box=new int[32];
                for(int i=0;i<32;i++)box[i]=Math.round(Integer.parseInt(a[i])*(i%2==0?worldW():worldH())/10000f);
                layoutHits();
            });}
        },"Host");
        web.loadUrl("file:///android_asset/index.html");
    }
    void js(String code){if(alive&&ready)web.evaluateJavascript(code,null);}
    void pauseScene(boolean p){
        paused=p;
        if(!alive)return;
        if(!p){
            web.onResume();applySettings();
            js("option('walk',"+prefs.getBoolean("walk",true)+" )");
        }else {hidePanel();cancelGesture();}
        js("pause("+p+")");
        if(p)web.onPause();
    }
    static boolean has(Context c,String id){
        try(InputStream in=c.getAssets().open(id+"/sit.png")){return true;}
        catch(IOException missing){return false;}
    }
    int selected(){
        int id=prefs.getInt("skin",0);
        if(id==2&&getContext().getFileStreamPath("pet.png").isFile())return 2;
        if(id==3&&has(getContext(),"human")||id==1&&has(getContext(),"tang"))return id;
        return has(getContext(),"anime")?0:2;
    }
    boolean available(){return skin!=2||getContext().getFileStreamPath("pet.png").isFile();}
    void reload(){
        skin=selected();

        if(!ready||!alive||!available())return;
        plush=null;
        applySettings();
        String data="";
        if(skin==2)try(InputStream in=getContext().openFileInput("pet.png")){
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] bytes=new byte[8192];int n;
            while((n=in.read(bytes))>0)out.write(bytes,0,n);
            data="data:image/png;base64,"+android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP);
        }catch(IOException e){return;}
        hidePanel();
        js("configure("+skin+","+prefs.getFloat("size",1)+",'"+data+"',"+prefs.getInt("auto",0)+","+prefs.getBoolean("walk",true)+")");
    }
    void command(String name){
        hidePanel();
        if(!ready)pending=name;else js("command('"+name+"')");
    }
    View target(boolean toy){
        View v=new View(getContext());
        v.setContentDescription(toy?"拖动大肥鱼":"哈基米，向上拉长，横向移动");
        v.setOnTouchListener((view,e)->{
            int type=e.getActionMasked();
            if(type==0){
                if(captured!=null)return false;
                captured=view;
                view.getParent().requestDisallowInterceptTouchEvent(true);
                wasOpen=panel!=null;hidePanel();
                moved=false;x0=e.getRawX();y0=e.getRawY();
            }
            if(captured!=view)return false;
            if(Math.hypot(e.getRawX()-x0,e.getRawY()-y0)>dp(5))moved=true;
            if(type==2&&!toy&&!moved)return true;
            if(type==5||type==6)type=3;
            int[] origin=origin();
            float x=(e.getRawX()-origin[0])/Math.max(1,worldW()),y=(e.getRawY()-origin[1])/Math.max(1,worldH());
            js("input("+type+","+toy+","+x+","+y+")");
            if(type==1||type==3){captured=null;layoutHits();
                if(box!=null&&Logic.open(wasOpen,moved,toy,type!=1,e.getEventTime()-e.getDownTime()))menu();}
            return true;
        });
        return v;
    }
    void remove(View v){
        if(wm==null)removeView(v);
        else if(layers.remove(v)!=null)try{wm.removeViewImmediate(v);}catch(RuntimeException ignored){}
    }
    void place(View v,int x,int y,int w,int h){
        if(!alive)return;
        if(v==captured)return;
        w=Math.min(worldW(),w);h=Math.min(Math.min(cap,worldH()),h);
        if(w<=0||h<=0){remove(v);return;}
        x=Logic.clamp(x,worldW(),w);y=Logic.clamp(y,Math.min(cap,worldH()),h);
        if(wm==null){
            LayoutParams p=new LayoutParams(w,h,Gravity.TOP|Gravity.LEFT);
            p.leftMargin=x;p.topMargin=y;
            if(v.getParent()==null)addView(v,p);else v.setLayoutParams(p);
            return;
        }
        WindowManager.LayoutParams p=layers.get(v);
        boolean add=p==null;
        if(add){
            p=new WindowManager.LayoutParams(w,h,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT);
            p.gravity=Gravity.TOP|Gravity.LEFT;
            if(android.os.Build.VERSION.SDK_INT>=30)p.setFitInsetsTypes(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            if(v==fishArt){
                p.flags|=WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
                p.alpha=Logic.alpha(prefs.getInt("fade",0));
            }
            layers.put(v,p);
        }else{
            float opacity=v==fishArt?Logic.alpha(prefs.getInt("fade",0)):1f;
            if(p.x==x&&p.y==y&&p.width==w&&p.height==h&&p.alpha==opacity)return;
            p.alpha=opacity;
        }
        p.x=x;p.y=y;p.width=w;p.height=h;
        try{if(add)wm.addView(v,p);else wm.updateViewLayout(v,p);}
        catch(RuntimeException e){FloatPet.close(getContext());}
    }
    void layoutHits(){
        if(box==null||!alive)return;
        if(wm!=null&&FloatPet.running!=null&&FloatPet.running.pet==this){
            int x=Logic.clamp(box[20],worldW(),1),y=Logic.clamp(box[21],cap,1);
            FloatPet.running.crop(x,y,Math.max(1,Math.min(worldW(),box[22])-x),Math.max(1,Math.min(cap,box[23])-y));
            drawFish();
        }
        for(int i=0;i<20;i+=4){
            int w=box[i+2],h=box[i+3];
            place(i==0?cat:i==4?fish:soap[i/4-2],box[i]-w/2,box[i+1]-h/2,w,h);
        }
        if(panel!=null&&(!adjusting||panel.getHeight()>cap||wm!=null&&layers.get(panel)!=null&&layers.get(panel).y+panel.getHeight()>cap))positionPanel();
    }
    void positionPanel(){
        int w=Math.min(worldW(),dp(216)),room=box[1]-box[3]/2-dp(32);
        int h=Math.min(dp(376),Math.max(dp(108),room));
        int panelX=box[0]-w/2;
        if(room<dp(108))panelX=box[0]<worldW()/2?box[0]+box[2]/2:box[0]-box[2]/2-w;
        place(panel,panelX,Logic.menuY(box[1],box[3],dp(32),h,Math.min(worldH(),cap)),w,h);
        if(wm==null)panel.bringToFront();
    }
    Button button(String s,Runnable run){
        Button b=new Button(getContext());
        b.setText(s);b.setTextSize(13);b.setTextColor(Color.WHITE);
        b.setPadding(0,0,0,0);b.setMinWidth(0);b.setMinHeight(0);
        GradientDrawable bg=new GradientDrawable();bg.setColor(0xff186659);bg.setCornerRadius(dp(12));b.setBackground(bg);
        b.setOnClickListener(v->run.run());return b;
    }
    void hidePanel(){
        removeCallbacks(dismiss);adjusting=false;
        if(panel!=null){remove(panel);panel=null;js("if(scene)scene.menu=false");}
    }
    void slider(LinearLayout list,String key,String title,int max,int def){
        TextView label=new TextView(getContext());label.setTextColor(0xff164846);label.setPadding(dp(10),0,0,0);
        SeekBar bar=new SeekBar(getContext());bar.setMax(max);bar.setProgress(prefs.getInt(key,def));
        label.setText(title+" "+bar.getProgress()+"%");
        list.addView(label);list.addView(bar,new LinearLayout.LayoutParams(-1,dp(38)));
        bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onProgressChanged(SeekBar v,int value,boolean user){
                if(!user)return;
                label.setText(title+" "+value+"%");prefs.edit().putInt(key,value).apply();
                applySettings();
            }
            public void onStartTrackingTouch(SeekBar v){adjusting=true;removeCallbacks(dismiss);}
            public void onStopTrackingTouch(SeekBar v){adjusting=false;schedule();}
        });
    }
    void menu(){
        if(panel!=null){hidePanel();return;}
        GridLayout grid=new GridLayout(getContext());grid.setColumnCount(2);
        ScrollView scroll=new ScrollView(getContext()){
            @Override public boolean dispatchTouchEvent(MotionEvent e){
                int a=e.getActionMasked();
                if(a==0){adjusting=true;removeCallbacks(dismiss);}
                boolean ok=super.dispatchTouchEvent(e);
                if(a==1||a==3){adjusting=false;if(panel!=null)positionPanel();schedule();}
                return ok;
            }
        };
        scroll.setBackgroundColor(0xfff3f8f3);
        LinearLayout list=new LinearLayout(getContext());list.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(list);panel=scroll;
        slider(list,"fade","透明度",80,0);slider(list,"gap","底部留白",90,0);
        list.addView(grid);js("if(scene)scene.menu=true");
        item(grid,"关闭菜单",this::hidePanel);
        item(grid,prefs.getBoolean("walk",true)?"暂停散步":"恢复散步",()->toggle("walk",true));
        if(skin!=2){
            item(grid,"逗猫棒 / 重玩",()->command("fish"));
            item(grid,"收鱼 / 复位",()->command("stop"));
            if(skin!=3){
            item(grid,"快进倒挂",()->command("demo"));
            item(grid,"随机动作",()->command("random"));
            item(grid,"滚圈圈",()->command("roll"));
            item(grid,"弹簧步",()->command("slinky"));

            int mode=prefs.getInt("auto",0);
            item(grid,new String[]{"闲长：关","闲长：少","闲长：长"}[mode],()->{
                int next=(mode+1)%3;
                prefs.edit().putInt("auto",next).apply();
                Toast.makeText(getContext(),new String[]{"关闭闲置变长","三分钟后稍长","三分钟后自由长"}[next],Toast.LENGTH_SHORT).show();
                change("size",prefs.getFloat("size",1));
            });
            }else{
                item(grid,"随机动作",()->command("random"));
                for(String pair:new String[]{"伸懒腰 stretch","转圈圈 spin","打瞌睡 doze","打游戏 game","变魔术 magic","吹泡泡 blow","敲电脑 work","偷懒 lazy"}){
                    String[] a=pair.split(" ");item(grid,a[0],()->command(a[1]));
                }
            }
            if(skin==3||skin==0&&has(getContext(),"anime")){
                item(grid,"吃小鱼干",()->command("eat"));
                if(skin==0)item(grid,"洗澡",()->command("bath"));
            }
            item(grid,"打盹",()->command("sleep"));
        }
        if(has(getContext(),"human"))item(grid,"人形",()->change("skin",3));
        item(grid,"叫她回来",()->command("home"));
        if(has(getContext(),"anime"))item(grid,"原版",()->change("skin",0));
        if(has(getContext(),"tang"))item(grid,"糖猫",()->change("skin",1));
        item(grid,"大小切换",()->{
            float s=prefs.getFloat("size",1);
            change("size",s==1?1.4f:s>1?.75f:1);
        });
        if(wm!=null)item(grid,"停止悬浮",()->FloatPet.close(getContext()));
        positionPanel();schedule();
    }
    void toggle(String key,boolean def){
        boolean next=!prefs.getBoolean(key,def);
        prefs.edit().putBoolean(key,next).apply();hidePanel();
        js("option('"+key+"',"+next+")");Home.refresh();
    }
    void change(String key,float v){
        if(key.equals("skin"))prefs.edit().putInt(key,(int)v).apply();else prefs.edit().putFloat(key,v).apply();
        reload();
        if(FloatPet.running!=null&&FloatPet.running.pet!=this)FloatPet.running.pet.reload();
        Home a=Home.active.get();if(a!=null&&a.pet!=this)a.pet.reload();
        Home.refresh();
    }
    void item(GridLayout g,String label,Runnable r){
        GridLayout.LayoutParams p=new GridLayout.LayoutParams();
        p.width=dp(100);p.height=dp(42);int m=dp(3);p.setMargins(m,m,m,m);
        g.addView(button(label,r),p);
    }
    @Override protected void onSizeChanged(int w,int h,int ow,int oh){
        super.onSizeChanged(w,h,ow,oh);
        if(wm!=null)return; // Cropping must not cancel a drag or reset the virtual viewport.
        if(captured!=null){js("input(3,false,0,0)");captured=null;}
        if(panel!=null&&(!adjusting||panel.getHeight()>cap||wm!=null&&layers.get(panel)!=null&&layers.get(panel).y+panel.getHeight()>cap))positionPanel();
    }
    void dispose(){
        if(!alive)return;
        hidePanel();alive=false;captured=null;
        for(View v:new ArrayList<>(layers.keySet()))remove(v);
        web.removeJavascriptInterface("Host");web.stopLoading();removeView(web);web.destroy();
    }
}
