package com.example.synco;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SyncoDownloaderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
