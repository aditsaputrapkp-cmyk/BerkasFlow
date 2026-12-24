import React from 'react'
import {createRoot} from 'react-dom/client'
import {ConfigProvider, App as AntApp, theme} from 'antd'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/inter/latin-800.css'
import 'antd/dist/reset.css'
import './style.css'
import Studio from './studio'
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider theme={{
      algorithm:theme.darkAlgorithm,
      token:{
        colorPrimary:'#43D9C0',colorLink:'#77E8D6',colorText:'#F1F8FC',
        colorTextSecondary:'#B4CDD9',colorTextTertiary:'#9CB8C8',
        colorTextPlaceholder:'#9CB8C8',colorTextDisabled:'#8BA5B4',
        colorBgLayout:'#071B2B',colorBgContainer:'#102D40',colorBgElevated:'#153649',
        colorBorder:'#36586B',colorBorderSecondary:'#244656',colorPrimaryBorder:'#43D9C0',
        colorSuccess:'#73DBB5',colorWarning:'#FFD08B',colorError:'#FFA398',colorInfo:'#82C9FC',
        borderRadius:12,fontFamily:'Inter, Arial, sans-serif',controlHeight:42,fontSize:14,
      },
      components:{
        Button:{fontWeight:600,primaryColor:'#071B2B',colorPrimary:'#43D9C0',colorPrimaryHover:'#80EBD9',colorPrimaryActive:'#33BDA8'},
        Menu:{itemBg:'transparent',itemColor:'#D4EAF1',itemHoverBg:'rgba(88,183,197,.14)',itemHoverColor:'#F1F8FC',
          itemSelectedBg:'rgba(67,217,192,.16)',itemSelectedColor:'#A2F7E7',horizontalItemSelectedColor:'#A2F7E7',
          itemHeight:46,itemBorderRadius:10},
        Steps:{colorTextDescription:'#B4CDD9',colorTextLightSolid:'#071B2B'},
        Switch:{colorTextQuaternary:'#587483'},
        Tabs:{horizontalItemGutter:24},
      },
    }}><AntApp><Studio/></AntApp></ConfigProvider>
  </React.StrictMode>
)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(error=>console.warn('BerkasFlow offline:',error))
}
