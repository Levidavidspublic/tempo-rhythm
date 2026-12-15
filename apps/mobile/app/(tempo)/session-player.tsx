import {Focus,Exercise} from '@/components/flow/Timer'
import {Missing,Page,useId} from '@/components/flow/UI'
import {useFlow} from '@/components/flow/App'
import {getGuidedMovementRoutineById,guidedMovementToSession} from '@/lib/movement-routines'
export default function Screen(){
 const {t}=useFlow()
 const id=useId('routine')
 const guided=getGuidedMovementRoutineById(id)
 return !id?<Focus/>:guided?<Exercise routine={guidedMovementToSession(guided)}/>:<Page title={t('Movement','תנועה')}><Missing/></Page>
}
