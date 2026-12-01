(function () {
  var style = getComputedStyle(document.documentElement);
  var accent = style.getPropertyValue('--accent').trim();
  var accent2 = style.getPropertyValue('--accent2').trim();
  var ink = style.getPropertyValue('--ink').trim();
  var muted = style.getPropertyValue('--muted').trim();
  var rule = style.getPropertyValue('--rule').trim();
  var bad = '#c0694f';

  // --- 图 2:每人分摊点数 ---
  var el2 = document.getElementById('chart-hp');
  if (el2) {
    var c2 = echarts.init(el2, null, { renderer: 'svg' });
    c2.setOption({
      animation: false,
      grid: { left: 60, right: 30, top: 40, bottom: 40 },
      tooltip: { appendToBody: true, formatter: function (p) { return p.name + ':' + p.value + ' 点'; } },
      xAxis: {
        type: 'category',
        data: ['旧口径', '本次更新', '可清空红线'],
        axisLine: { lineStyle: { color: rule } },
        axisLabel: { color: muted }
      },
      yAxis: {
        type: 'value', name: '点 / 人',
        nameTextStyle: { color: muted },
        axisLine: { show: false }, axisTick: { show: false },
        splitLine: { lineStyle: { color: rule } },
        axisLabel: { color: muted }
      },
      series: [{
        type: 'bar', barWidth: '46%',
        data: [
          { value: 300, itemStyle: { color: muted } },
          { value: 320, itemStyle: { color: accent } },
          { value: 360, itemStyle: { color: bad, opacity: 0.55 } }
        ],
        label: { show: true, position: 'top', color: ink, fontFamily: 'GeistMono, monospace' },
        markLine: {
          symbol: 'none', silent: true,
          lineStyle: { color: bad, type: 'dashed', width: 1.5 },
          label: { color: bad, formatter: '越过即永远打不空' },
          data: [{ yAxis: 360 }]
        }
      }]
    });
    window.addEventListener('resize', function () { c2.resize(); });
  }

  // --- 图 3:掉落概率口径 ---
  var el3 = document.getElementById('chart-drop');
  if (el3) {
    var c3 = echarts.init(el3, null, { renderer: 'svg' });
    c3.setOption({
      animation: false,
      grid: { left: 60, right: 30, top: 46, bottom: 40 },
      tooltip: { appendToBody: true, formatter: function (p) { return p.seriesName + ' · ' + p.name + ':' + p.value + '%'; } },
      legend: { data: ['小怪', '首领'], textStyle: { color: muted }, top: 6 },
      xAxis: {
        type: 'category',
        data: ['本图特产', '宝石', '灵材'],
        axisLine: { lineStyle: { color: rule } },
        axisLabel: { color: muted }
      },
      yAxis: {
        type: 'value', max: 80, name: '%',
        nameTextStyle: { color: muted },
        axisLine: { show: false }, axisTick: { show: false },
        splitLine: { lineStyle: { color: rule } },
        axisLabel: { color: muted }
      },
      series: [
        {
          name: '小怪', type: 'bar', barWidth: '30%',
          itemStyle: { color: accent },
          data: [8, 12, 18],
          label: { show: true, position: 'top', color: muted, fontSize: 11 }
        },
        {
          name: '首领', type: 'bar', barWidth: '30%',
          itemStyle: { color: accent2 },
          data: [50, 60, 75],
          label: { show: true, position: 'top', color: muted, fontSize: 11 }
        }
      ]
    });
    window.addEventListener('resize', function () { c3.resize(); });
  }
})();
