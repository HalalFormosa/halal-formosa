# Generates the Android home-screen widget resources (light + dark from one template).
# Run from the repo root: python scripts/generate-android-widgets.py android/app/src/main/res
import os, sys

RES = sys.argv[1]
A = 'xmlns:android="http://schemas.android.com/apk/res/android"'
T = 'xmlns:tools="http://schemas.android.com/tools"'

def write(rel, text):
    path = os.path.join(RES, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text.strip() + '\n')
    print('wrote', rel)

# ---------------------------------------------------------------- colours
# Fallback (Android 8-11): fixed neutral palette.
# Android 12+: Material You colours taken from the user's wallpaper.
FALLBACK = {
    'light': dict(bg=('#FFFFFF', 0.94), tile=('#000000', 0.06), ripple=('#000000', 0.14), track=('#000000', 0.08)),
    'dark':  dict(bg=('#141416', 0.90), tile=('#FFFFFF', 0.09), ripple=('#FFFFFF', 0.18), track=('#FFFFFF', 0.14)),
}
DYNAMIC = {
    'light': dict(bg=('@android:color/system_neutral1_50', 0.92), tile=('@android:color/system_accent2_100', 0.85),
                  ripple=('@android:color/system_accent1_600', 0.22), track=('@android:color/system_accent2_200', 1.0)),
    'dark':  dict(bg=('@android:color/system_neutral1_900', 0.88), tile=('@android:color/system_neutral2_800', 0.85),
                  ripple=('@android:color/system_accent1_200', 0.25), track=('@android:color/system_neutral2_700', 1.0)),
}
for folder, table in (('color', FALLBACK), ('color-v31', DYNAMIC)):
    for theme, items in table.items():
        for name, (col, alpha) in items.items():
            write(f'{folder}/widget_{theme}_{name}_c.xml', f'''
<?xml version="1.0" encoding="utf-8"?>
<!-- Generated: widget {theme} {name} ({'wallpaper colours, Android 12+' if folder.endswith('v31') else 'fallback'}) -->
<selector {A}>
    <item android:color="{col}" android:alpha="{alpha}" />
</selector>''')

write('values-v31/widget_colors.xml', f'''
<?xml version="1.0" encoding="utf-8"?>
<!-- Android 12+: widget text follows the wallpaper (Material You). Brand orange stays as the accent. -->
<resources>
    <color name="widget_light_text">@android:color/system_neutral1_900</color>
    <color name="widget_light_muted">@android:color/system_neutral2_600</color>
    <color name="widget_dark_text">@android:color/system_neutral1_50</color>
    <color name="widget_dark_muted">@android:color/system_neutral2_200</color>
</resources>''')

write('values/widget_dimens.xml', '''
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <dimen name="widget_radius">24dp</dimen>
    <dimen name="widget_inner_radius">16dp</dimen>
</resources>''')
write('values-v31/widget_dimens.xml', '''
<?xml version="1.0" encoding="utf-8"?>
<!-- Android 12+: match the launcher's own widget corner radius. -->
<resources>
    <dimen name="widget_radius">@android:dimen/system_app_widget_background_radius</dimen>
    <dimen name="widget_inner_radius">@android:dimen/system_app_widget_inner_radius</dimen>
</resources>''')

# ---------------------------------------------------------------- drawables
for theme in ('light', 'dark'):
    write(f'drawable/widget_background_{theme}.xml', f'''
<?xml version="1.0" encoding="utf-8"?>
<shape {A} android:shape="rectangle">
    <solid android:color="@color/widget_{theme}_bg_c" />
    <corners android:radius="@dimen/widget_radius" />
</shape>''')
    # Ripple = the animated press feedback the launcher plays on tap.
    write(f'drawable/widget_button_bg_{theme}.xml', f'''
<?xml version="1.0" encoding="utf-8"?>
<ripple {A} android:color="@color/widget_{theme}_ripple_c">
    <item android:id="@android:id/mask">
        <shape android:shape="rectangle">
            <solid android:color="#FFFFFF" />
            <corners android:radius="@dimen/widget_inner_radius" />
        </shape>
    </item>
    <item>
        <shape android:shape="rectangle">
            <solid android:color="@color/widget_{theme}_tile_c" />
            <corners android:radius="@dimen/widget_inner_radius" />
        </shape>
    </item>
</ripple>''')
    write(f'drawable/widget_progress_{theme}.xml', f'''
<?xml version="1.0" encoding="utf-8"?>
<layer-list {A}>
    <item android:id="@android:id/background">
        <shape android:shape="rectangle">
            <solid android:color="@color/widget_{theme}_track_c" />
            <corners android:radius="3dp" />
        </shape>
    </item>
    <item android:id="@android:id/progress">
        <clip>
            <shape android:shape="rectangle">
                <solid android:color="@color/widget_{theme}_accent" />
                <corners android:radius="3dp" />
            </shape>
        </clip>
    </item>
</layer-list>''')

write('drawable/widget_button_primary.xml', f'''
<?xml version="1.0" encoding="utf-8"?>
<!-- Main Scan button: brand orange with black content (brand rule: black on orange). -->
<ripple {A} android:color="#40000000">
    <item android:id="@android:id/mask">
        <shape android:shape="rectangle">
            <solid android:color="#FFFFFF" />
            <corners android:radius="@dimen/widget_inner_radius" />
        </shape>
    </item>
    <item>
        <shape android:shape="rectangle">
            <solid android:color="#E67E22" />
            <corners android:radius="@dimen/widget_inner_radius" />
        </shape>
    </item>
</ripple>''')

# Material "explore" compass icon (Apache 2.0, same family as the other widget icons)
write('drawable/ic_widget_qibla.xml', f'''
<?xml version="1.0" encoding="utf-8"?>
<vector {A}
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#000000"
        android:pathData="M12,10.9c-0.61,0 -1.1,0.49 -1.1,1.1s0.49,1.1 1.1,1.1c0.61,0 1.1,-0.49 1.1,-1.1s-0.49,-1.1 -1.1,-1.1zM12,2C6.48,2 2,6.48 2,12s4.48,10 10,10 10,-4.48 10,-10S17.52,2 12,2zM14.19,14.19L6,18l3.81,-8.19L18,6l-3.81,8.19z" />
</vector>''')

# ---------------------------------------------------------------- layouts
def button(theme, bid, icon, label_res, size, primary=False, label_id=None, show_label=True):
    # Every size shows the action's name under its icon: icons alone confused people.
    # Small and medium are short, so their icons are smaller and the name shrinks to
    # fit long labels such as "Auto Capture" instead of being cut off.
    icon_dp = {'s': 18, 'm': 20, 'l': 26}[size]
    text_sp = {'s': 10, 'm': 10, 'l': 12}[size]
    bg = '@drawable/widget_button_primary' if primary else f'@drawable/widget_button_bg_{theme}'
    fg = '#000000' if primary else f'@color/widget_{theme}_text'
    lid = f'\n                android:id="@+id/{label_id}"' if label_id else ''
    if size == 'l':
        sizing = f'''
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_marginTop="3dp"
                android:textSize="{text_sp}sp"'''
    else:
        sizing = f'''
                android:layout_width="match_parent"
                android:layout_height="{text_sp + 4}dp"
                android:layout_marginTop="2dp"
                android:gravity="center"
                android:textSize="{text_sp}sp"
                android:autoSizeTextType="uniform"
                android:autoSizeMinTextSize="7sp"
                android:autoSizeMaxTextSize="{text_sp}sp"
                android:autoSizeStepGranularity="0.5sp"
                android:includeFontPadding="false"'''
    label = f'''
            <TextView{lid}{sizing}
                android:text="@string/{label_res}"
                android:textStyle="bold"
                android:maxLines="1"
                android:ellipsize="end"
                android:textColor="{fg}" />''' if show_label else ''
    return f'''
        <LinearLayout
            android:id="@+id/{bid}"
            android:layout_width="0dp"
            android:layout_height="match_parent"
            android:layout_weight="1"
            android:layout_marginStart="3dp"
            android:layout_marginEnd="3dp"
            android:orientation="vertical"
            android:gravity="center"
            android:paddingStart="2dp"
            android:paddingEnd="2dp"
            android:background="{bg}"
            android:contentDescription="@string/{label_res}">

            <ImageView
                android:layout_width="{icon_dp}dp"
                android:layout_height="{icon_dp}dp"
                android:src="@drawable/{icon}"
                android:tint="{fg}"
                android:importantForAccessibility="no"
                tools:ignore="UseAppTint" />{label}
        </LinearLayout>'''

def buttons(theme, size, show_labels=True, height='0dp', weight='\n        android:layout_weight="1"'):
    return f'''
    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="{height}"{weight}
        android:layout_marginStart="-3dp"
        android:layout_marginEnd="-3dp"
        android:orientation="horizontal">
{button(theme, 'widget_btn_scan', 'ic_widget_scan', 'widget_action_scan', size, primary=True, label_id='widget_scan_label', show_label=show_labels)}
{button(theme, 'widget_btn_barcode', 'ic_widget_barcode', 'widget_action_barcode', size, show_label=show_labels)}
{button(theme, 'widget_btn_explore', 'ic_widget_map', 'widget_action_explore', size, show_label=show_labels)}
{button(theme, 'widget_btn_qibla', 'ic_widget_qibla', 'widget_action_qibla', size, show_label=show_labels)}
    </LinearLayout>'''

def header(theme, size):
    time_sp = {'m': 24, 'l': 30}[size]
    return f'''
    <!-- Shown when the app has synced prayer times -->
    <LinearLayout
        android:id="@+id/widget_prayer_header"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="vertical">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:orientation="horizontal"
            android:gravity="bottom">

            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:orientation="vertical">

                <LinearLayout
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:orientation="horizontal"
                    android:gravity="center_vertical">

                    <ImageView
                        android:layout_width="16dp"
                        android:layout_height="16dp"
                        android:src="@mipmap/ic_launcher_round"
                        android:importantForAccessibility="no" />

                    <TextView
                        android:layout_width="wrap_content"
                        android:layout_height="wrap_content"
                        android:layout_marginStart="6dp"
                        android:text="@string/widget_next_prayer"
                        android:textSize="11sp"
                        android:textColor="@color/widget_{theme}_muted" />
                </LinearLayout>

                <TextView
                    android:id="@+id/widget_next_name"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="1dp"
                    android:text="@string/widget_prayer_asr"
                    android:textSize="{14 if size == 'm' else 16}sp"
                    android:textStyle="bold"
                    android:textColor="@color/widget_{theme}_accent" />
            </LinearLayout>

            <LinearLayout
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:orientation="vertical"
                android:gravity="end">

                <TextView
                    android:id="@+id/widget_next_time"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="@string/widget_prayer_sample_asr"
                    android:textSize="{time_sp}sp"
                    android:textStyle="bold"
                    android:includeFontPadding="false"
                    android:fontFeatureSettings="tnum"
                    android:textColor="@color/widget_{theme}_text" />

                <!-- Live countdown: ticks every second on the home screen -->
                <Chronometer
                    android:id="@+id/widget_countdown"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:textSize="11sp"
                    android:fontFeatureSettings="tnum"
                    android:textColor="@color/widget_{theme}_muted" />
            </LinearLayout>
        </LinearLayout>

        <ProgressBar
            android:id="@+id/widget_progress"
            style="@android:style/Widget.ProgressBar.Horizontal"
            android:layout_width="match_parent"
            android:layout_height="4dp"
            android:layout_marginTop="6dp"
            android:max="1000"
            android:progress="450"
            android:indeterminate="false"
            android:progressDrawable="@drawable/widget_progress_{theme}" />
    </LinearLayout>

    <!-- Shown until prayer times are synced -->
    <LinearLayout
        android:id="@+id/widget_brand"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="horizontal"
        android:gravity="center_vertical"
        android:visibility="gone">

        <ImageView
            android:layout_width="20dp"
            android:layout_height="20dp"
            android:src="@mipmap/ic_launcher_round"
            android:importantForAccessibility="no" />

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginStart="8dp"
            android:text="@string/app_name"
            android:textSize="14sp"
            android:textStyle="bold"
            android:textColor="@color/widget_{theme}_text" />
    </LinearLayout>'''

def header_medium(theme):
    # The 2-row widget is short: prayer name and countdown on the left, time on the
    # right, one row high, so the buttons below keep room for their names.
    return f'''
    <!-- Shown when the app has synced prayer times -->
    <LinearLayout
        android:id="@+id/widget_prayer_header"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="vertical">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:orientation="horizontal"
            android:gravity="center_vertical">

            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:orientation="vertical">

                <TextView
                    android:id="@+id/widget_next_name"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="@string/widget_prayer_asr"
                    android:textSize="14sp"
                    android:textStyle="bold"
                    android:includeFontPadding="false"
                    android:textColor="@color/widget_{theme}_accent" />

                <!-- Live countdown: ticks every second on the home screen -->
                <Chronometer
                    android:id="@+id/widget_countdown"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="1dp"
                    android:textSize="11sp"
                    android:includeFontPadding="false"
                    android:fontFeatureSettings="tnum"
                    android:textColor="@color/widget_{theme}_muted" />
            </LinearLayout>

            <TextView
                android:id="@+id/widget_next_time"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:text="@string/widget_prayer_sample_asr"
                android:textSize="24sp"
                android:textStyle="bold"
                android:includeFontPadding="false"
                android:fontFeatureSettings="tnum"
                android:textColor="@color/widget_{theme}_text" />
        </LinearLayout>

        <ProgressBar
            android:id="@+id/widget_progress"
            style="@android:style/Widget.ProgressBar.Horizontal"
            android:layout_width="match_parent"
            android:layout_height="4dp"
            android:layout_marginTop="5dp"
            android:max="1000"
            android:progress="450"
            android:indeterminate="false"
            android:progressDrawable="@drawable/widget_progress_{theme}" />
    </LinearLayout>

    <!-- Shown until prayer times are synced -->
    <LinearLayout
        android:id="@+id/widget_brand"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="horizontal"
        android:gravity="center_vertical"
        android:visibility="gone">

        <ImageView
            android:layout_width="20dp"
            android:layout_height="20dp"
            android:src="@mipmap/ic_launcher_round"
            android:importantForAccessibility="no" />

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginStart="8dp"
            android:text="@string/app_name"
            android:textSize="14sp"
            android:textStyle="bold"
            android:textColor="@color/widget_{theme}_text" />
    </LinearLayout>'''

def footer(theme, top=8):
    return f'''
    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="{top}dp"
        android:orientation="horizontal"
        android:gravity="center_vertical">

        <TextView
            android:id="@+id/widget_quota_text"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:maxLines="1"
            android:ellipsize="end"
            android:textSize="11sp"
            android:textColor="@color/widget_{theme}_muted"
            tools:text="3 scans left today" />

        <TextView
            android:id="@+id/widget_qibla_text"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginStart="8dp"
            android:maxLines="1"
            android:textSize="11sp"
            android:textStyle="bold"
            android:textColor="@color/widget_{theme}_muted"
            android:visibility="gone"
            tools:text="Qibla 286.6° WNW" />
    </LinearLayout>'''

def root(theme, pad, body):
    return f'''
<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by scripts/generate-android-widgets.py. Edit the generator, not this file. -->
<LinearLayout {A}
    {T}
    android:id="@android:id/background"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="{pad}dp"
    android:clipToOutline="true"
    android:background="@drawable/widget_background_{theme}"
    tools:targetApi="31">
{body}
</LinearLayout>'''

for theme in ('light', 'dark'):
    # Compact (1 row): next prayer on the left, four icon buttons on the right
    compact = f'''
    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="horizontal"
        android:gravity="center_vertical">

        <LinearLayout
            android:id="@+id/widget_prayer_header"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginStart="4dp"
            android:layout_marginEnd="8dp"
            android:orientation="vertical">

            <TextView
                android:id="@+id/widget_next_name"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:text="@string/widget_prayer_asr"
                android:textSize="11sp"
                android:textStyle="bold"
                android:textColor="@color/widget_{theme}_accent" />

            <TextView
                android:id="@+id/widget_next_time"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:text="@string/widget_prayer_sample_asr"
                android:textSize="18sp"
                android:textStyle="bold"
                android:includeFontPadding="false"
                android:fontFeatureSettings="tnum"
                android:textColor="@color/widget_{theme}_text" />

            <Chronometer
                android:id="@+id/widget_countdown"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:textSize="10sp"
                android:fontFeatureSettings="tnum"
                android:textColor="@color/widget_{theme}_muted" />
        </LinearLayout>

        <ImageView
            android:id="@+id/widget_brand"
            android:layout_width="28dp"
            android:layout_height="28dp"
            android:layout_marginStart="4dp"
            android:layout_marginEnd="8dp"
            android:src="@mipmap/ic_launcher_round"
            android:visibility="gone"
            android:importantForAccessibility="no" />
{buttons(theme, 's', height='match_parent', weight=chr(10) + '        android:layout_weight="1"').replace('android:layout_width="match_parent"', 'android:layout_width="0dp"', 1)}
    </LinearLayout>'''
    write(f'layout/widget_quick_actions_{theme}.xml', root(theme, 8, compact))

    medium = header_medium(theme) + f'''

    <View
        android:layout_width="match_parent"
        android:layout_height="6dp" />
''' + buttons(theme, 'm') + footer(theme, top=4)
    write(f'layout/widget_quick_actions_{theme}_2x.xml', root(theme, 12, medium))

    large = header(theme, 'l') + f'''

    <include
        layout="@layout/widget_prayer_strip_{theme}"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="10dp"
        android:layout_marginBottom="10dp" />
''' + buttons(theme, 'l') + footer(theme)
    write(f'layout/widget_quick_actions_{theme}_3x.xml', root(theme, 14, large))

    cols = []
    for p in ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha'):
        cols.append(f'''
    <LinearLayout
        android:id="@+id/widget_prayer_{p}"
        android:layout_width="0dp"
        android:layout_height="wrap_content"
        android:layout_weight="1"
        android:orientation="vertical"
        android:gravity="center">

        <TextView
            android:id="@+id/widget_prayer_{p}_name"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="@string/widget_prayer_{p}"
            android:textSize="10sp"
            android:maxLines="1"
            android:textColor="@color/widget_{theme}_muted" />

        <TextView
            android:id="@+id/widget_prayer_{p}_time"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginTop="1dp"
            android:text="@string/widget_prayer_sample_{p}"
            android:textSize="13sp"
            android:textStyle="bold"
            android:fontFeatureSettings="tnum"
            android:textColor="@color/widget_{theme}_text" />
    </LinearLayout>''')
    write(f'layout/widget_prayer_strip_{theme}.xml', f'''
<?xml version="1.0" encoding="utf-8"?>
<!-- Generated. Five prayer columns; the next one is highlighted in code. -->
<LinearLayout {A}
    android:id="@+id/widget_prayer_strip"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:orientation="horizontal">
{''.join(cols)}
</LinearLayout>''')
