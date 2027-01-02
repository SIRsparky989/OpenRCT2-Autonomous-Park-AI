package nl.sirsparky.parkexternal;
import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.*;
import android.view.Gravity;
import android.widget.*;
public final class MainActivity extends Activity {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private TextView status; private Button start,stop;
    private final Runnable refresh=new Runnable(){public void run(){
        status.setText(ExternalService.status+"\n"+ExternalService.metrics+"\n127.0.0.1:47848");
        start.setEnabled(!ExternalService.running);stop.setEnabled(ExternalService.running);handler.postDelayed(this,500);
    }};
    @Override public void onCreate(Bundle b){
        super.onCreate(b);LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);l.setGravity(Gravity.CENTER_HORIZONTAL);
        int p=(int)(24*getResources().getDisplayMetrics().density);l.setPadding(p,p*2,p,p);
        TextView title=new TextView(this);title.setText("Park AI\nExternal Engine");title.setTextSize(26);title.setTextColor(Color.WHITE);l.addView(title);
        TextView description=new TextView(this);description.setText("\n167 AI motors run in this app, not inside OpenRCT2. Preview and limited live management pilot. Start the engine, then start the bridge in your park.\n");description.setTextSize(16);l.addView(description);
        status=new TextView(this);status.setTextSize(16);l.addView(status);
        start=new Button(this);start.setText("Start external engine");l.addView(start);
        stop=new Button(this);stop.setText("Stop external engine");l.addView(stop);
        start.setOnClickListener(v->{try{startForegroundService(new Intent(this,ExternalService.class));
            if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},10);
        }catch(RuntimeException e){ExternalService.status="Cannot start: "+e.getClass().getSimpleName();}});
        stop.setOnClickListener(v->stopService(new Intent(this,ExternalService.class)));setContentView(l);
    }
    @Override public void onResume(){super.onResume();handler.removeCallbacks(refresh);refresh.run();}
    @Override public void onPause(){handler.removeCallbacks(refresh);super.onPause();}
}
