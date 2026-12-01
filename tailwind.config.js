/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,ts}'],
  theme: {
    extend: {
      colors: {
        /**
         * 归墟纪 × x.ai 设计语言(awesome-design-md)。
         *
         * 唯一画布是近黑 #0a0a0a;抬升只靠「炭灰面板 + 发丝描边」,不用投影。
         * 白色是主色(主按钮、正文、焦点环),落日橙是唯一常驻强调色,
         * 暮紫/暮蓝只留给品阶与特殊语义。旧的 void / bronze 键名保留为语义别名,
         * 模板无需改动就能吃到新皮肤。
         */
        canvas: {
          DEFAULT: '#0a0a0a',
          soft: '#1a1c20',
          card: '#191919',
          mid: '#363a3f'
        },
        hairline: {
          DEFAULT: '#212327',
          strong: '#363a3f'
        },
        ink: '#ffffff',
        body: '#dadbdf',
        mute: '#7d8187',
        void: {
          950: '#0a0a0a',
          900: '#101011',
          800: '#191919',
          700: '#212327',
          600: '#363a3f'
        },
        bronze: {
          DEFAULT: '#ff7a17',
          bright: '#ffc285'
        },
        sunset: {
          DEFAULT: '#ff7a17',
          soft: '#ffc285'
        },
        dusk: '#7c3aed',
        twilight: '#c4b5fd',
        breeze: '#a0c3ec',
        midnight: '#0d1726',

        /**
         * 旧语义色收口(只有用到的档位被改写,其余档位保持 Tailwind 默认)。
         *
         * 来历:全站早期用 emerald/red/amber/violet/sky 表达「正/负/警示/特殊/信息」,
         * 分布在上百个组件里。逐文件改写既动不到底,也容易漏;更关键的是
         * x.ai 的色板只有「白 + 落日橙 + 暮紫 + 暮蓝」四支强调色 ——
         * 一旦某个页面冒出饱和的翠绿,整站的统一感就破在最不起眼的一格上。
         *
         * 所以按**语义**收口,而不是按文件:正 → 暮蓝,负/警示 → 落日橙,
         * 特殊 → 暮紫,信息 → 暮蓝。改一处,全站旧类名都落到同一支色系上,
         * 后续新代码也不必再记「旧色还在不在」。
         */
        emerald: {
          200: '#c9dcf2',
          300: '#a0c3ec',
          400: '#7fa8d6',
          500: '#5b7fa6',
          600: '#41627f',
          900: '#1a2733',
          950: '#0d1726'
        },
        red: {
          200: '#ffc285',
          300: '#ff9a4d',
          400: '#ff7a17',
          500: '#e2650c',
          900: '#3a1c06',
          950: '#1e0f04'
        },
        rose: { 400: '#ff7a17' },
        amber: {
          200: '#ffe0c2',
          300: '#ffc285',
          400: '#ffa454',
          500: '#ff7a17',
          900: '#3a2208',
          950: '#1f1204'
        },
        violet: {
          200: '#d8c9fd',
          300: '#c4b5fd',
          400: '#a78bfa',
          500: '#7c3aed',
          950: '#1a1030'
        },
        sky: {
          300: '#c3d9ef',
          400: '#a0c3ec'
        }
      },
      fontFamily: {
        // x.ai:几何无衬线走全部 UI,等宽大写走眉标/计数
        sans: [
          'Inter',
          'HarmonyOS Sans SC',
          'PingFang SC',
          'Noto Sans SC',
          'Microsoft YaHei',
          'system-ui',
          'sans-serif'
        ],
        mono: [
          'Geist Mono',
          'JetBrains Mono',
          'SFMono-Regular',
          'ui-monospace',
          'Menlo',
          'Consolas',
          'monospace'
        ],
        // 只留给「归墟纪」品牌字与开屏:水墨气口,不参与 UI 排版
        kai: ['"Noto Serif SC"', '"Songti SC"', '"STSong"', 'serif']
      },
      borderRadius: {
        sm: '8px',
        md: '10px',
        lg: '12px',
        pill: '9999px'
      },
      letterSpacing: {
        eyebrow: '0.14em',
        brand: '0.26em'
      }
    }
  },
  plugins: []
}
