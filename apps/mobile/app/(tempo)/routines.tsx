// docs/design/v3/screens/mobile/routines.html
import {Items} from '@/components/flow/Life'
import {BreathworkTimer} from '@/components/flow/Timer'
import {Row,Go,A} from '@/components/flow/UI'
import {useFlow} from '@/components/flow/App'
import {namedBreathPatterns} from '@/lib/breathwork-patterns'
import {useState} from 'react'
export default function Screen(){
 const {t}=useFlow()
 const [show,set]=useState(false)
 return <Items kind="routine"><Row>
 <Go href="/movement" label={t('Movement','תנועה')}/><Go href="/breathwork" label={t('Breathwork','נשימה')}/><Go href="/session-player" label={t('Focus','מיקוד')}/>
 <A label={t('Quick breath','נשימה קצרה')} selected={show} onPress={()=>set(!show)}/></Row>
 {show?<BreathworkTimer pattern={namedBreathPatterns.coherence.pattern}/>:null}</Items>
}
