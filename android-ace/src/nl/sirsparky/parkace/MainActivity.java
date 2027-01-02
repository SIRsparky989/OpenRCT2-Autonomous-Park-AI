package nl.sirsparky.parkace;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Local-only utility. User explicitly starts and stops the server. */
public final class MainActivity extends Activity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private TextView status;
    private Button start, stop;
    private final Runnable refresh = new Runnable() {
        public void run() {
            status.setText(CalculationService.status + "\nJobs completed: " + CalculationService.jobs
                + "\nLast calculation: " + CalculationService.lastMs + " ms\n127.0.0.1:47847");
            start.setEnabled(!CalculationService.running);
            stop.setEnabled(CalculationService.running);
            handler.postDelayed(this, 750);
        }
    };
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER_HORIZONTAL);
        int p = (int)(24 * getResources().getDisplayMetrics().density);
        layout.setPadding(p, p, p, p);
        TextView title = new TextView(this);
        title.setText("Park AI\nCalculation Engine");
        title.setTextSize(26);
        title.setTextColor(Color.WHITE);
        layout.addView(title);
        TextView description = new TextView(this);
        description.setText("\nOptional local worker for OpenRCT2. No cloud, account, park files or game control. Start here, then return to your game.\n");
        description.setTextSize(16);
        layout.addView(description);
        status = new TextView(this);
        status.setTextSize(18);
        layout.addView(status);
        start = new Button(this); start.setText("Start calculation engine"); layout.addView(start);
        stop = new Button(this); stop.setText("Stop calculation engine"); layout.addView(stop);
        start.setOnClickListener(v -> {
            try {
                startForegroundService(new Intent(this, CalculationService.class));
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 10);
            } catch (RuntimeException e) { CalculationService.status = "Could not start: " + e.getClass().getSimpleName(); }
        });
        stop.setOnClickListener(v -> stopService(new Intent(this, CalculationService.class)));
        setContentView(layout);
    }
    @Override public void onResume() { super.onResume(); handler.removeCallbacks(refresh); refresh.run(); }
    @Override public void onPause() { handler.removeCallbacks(refresh); super.onPause(); }
}
