import {useEffect, useRef, useState} from 'react'
import type {ReefRenderer} from './reef-scene'

function useMedia(query:string) {
  const [matches,setMatches] = useState(()=>matchMedia(query).matches)
  useEffect(()=>{
    const media = matchMedia(query)
    const sync = ()=>setMatches(media.matches)
    media.addEventListener('change',sync)
    sync()
    return ()=>media.removeEventListener('change',sync)
  },[query])
  return matches
}

export function useReefAnimation(enabled:boolean,eco:boolean) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<ReefRenderer>(null)
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)')
  const compact = useMedia('(max-width: 850px), (pointer: coarse)')
  const [tabVisible,setTabVisible] = useState(!document.hidden)
  const [requested,setRequested] = useState(false)
  const [paused,setPaused] = useState(false)
  const [ready,setReady] = useState(false)
  const [failed,setFailed] = useState(false)
  const allowed = enabled && !eco && !reducedMotion && !failed
  const playing = allowed && !paused && tabVisible

  useEffect(()=>{
    const sync = ()=>setTabVisible(!document.hidden)
    document.addEventListener('visibilitychange',sync)
    return ()=>document.removeEventListener('visibilitychange',sync)
  },[])

  useEffect(()=>{
    if (playing) setRequested(true)
  },[playing])

  useEffect(()=>{
    const element = canvas.current
    if (!requested || !allowed || !element) return
    const controller = new AbortController()
    const fail = ()=>setFailed(true)
    const contextLost = (event:Event)=>{
      event.preventDefault()
      fail()
    }
    element.addEventListener('webglcontextlost',contextLost)
    setReady(false)
    import('./reef-scene')
      .then(({createReef})=>createReef(element,compact,controller.signal,fail))
      .then(scene=>{
        if (controller.signal.aborted) {
          scene.dispose()
          return
        }
        renderer.current = scene
        setReady(true)
      })
      .catch(()=>{if (!controller.signal.aborted) fail()})
    return ()=>{
      controller.abort()
      element.removeEventListener('webglcontextlost',contextLost)
      renderer.current?.dispose()
      renderer.current = null
    }
  },[requested,allowed,compact])

  useEffect(()=>{
    if (ready) renderer.current?.setRunning(playing)
  },[ready,playing])

  return {canvas,canPause:allowed,requested,showScene:ready && allowed && !paused,motionRunning:ready && playing,paused,
    togglePause:()=>setPaused(value=>!value)}
}
