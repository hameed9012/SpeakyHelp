import { useEffect, useRef } from 'react'
import { Modal } from './Modal'
import { confirmStartInterview } from '../actions'

export function ConsentModal() {
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => ok.current?.focus(), [])
  return (
    <Modal label="Recording notice">
      <p className="m-0 text-[15px] leading-relaxed">This session will be transcribed. Let the other participants know.</p>
      <div className="mt-5 flex justify-end">
        <button ref={ok} className="btn btn-primary min-w-20" onClick={() => void confirmStartInterview()}>
          OK
        </button>
      </div>
    </Modal>
  )
}
