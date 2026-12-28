/** Split rocks and foam. The long left strokes extend beyond the viewBox. */
export function Wave({ className, preserveAspectRatio }: { className?: string; preserveAspectRatio?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={className}
      viewBox="0 0 480 320"
      preserveAspectRatio={preserveAspectRatio}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <g className="distance" opacity=".58">
        <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M-102 241C-31 216 4 221 66 168L120 136 201 127 270 189 21 240Q-11 221 -102 241Z"/>
        <path fill="var(--tp-water, var(--tp-wave-light))" d="M-95 242C-37 220 21 227 88 168Q123 135 199 141L210 229Q-22 221 -95 242Z"/>
        <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M-37 228Q39 217 65 193L45 212Q92 198 127 156L169 162 95 235Z"/>
        <path fill="var(--tp-foam, var(--tp-on-accent))" d="M-44 216Q15 206 54 183Q34 202 -44 216ZM19 211Q58 197 87 169Q63 199 19 211Z"/>
      </g>
      <path fill="var(--tp-water, var(--tp-wave-light))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="2" d="M-880 440C-540 398 -370 255 -210 255Q-71 251 4 222C68 200 63 149 124 126C192 101 252 92 299 55Q368 -1 503 24V525H-880Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M4 227C96 186 78 146 149 128C225 108 276 94 322 57Q372 13 509 35V270L94 261Z"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M268 120Q326 34 431 44C372 48 350 63 331 82Q372 51 501 48V198L245 253Z"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M37 207C85 165 61 134 187 115L165 127C88 134 89 179 37 207Z"/>
      <path fill="none" stroke="var(--tp-foam, var(--tp-on-accent))" strokeWidth="0.9" d="M31 215C72 193 83 145 146 136M45 215Q69 198 83 181M83 171Q108 138 152 134M299 76Q335 37 409 33"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="1.7" d="M76 160Q95 124 138 119L125 117Q146 109 173 109L168 106C187 108 239 91 267 70L289 60 308 43Q321 33 340 30L331 28Q359 15 371 17Q395 7 430 13L447 11 483 19 503 34Q462 24 434 30L426 28Q380 25 366 37L372 31Q339 40 315 59L318 53Q295 78 269 87L275 80C252 96 233 100 191 119Q164 131 145 128L151 126Q99 131 76 160Z"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M88 144Q105 126 146 123L141 121Q171 121 190 113Q181 121 157 125Q113 125 88 144ZM267 82L316 46 305 58Q330 35 360 31Q337 37 308 58L310 54ZM345 27Q387 18 418 23L408 21 434 24Q391 16 345 27Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" d="M254 70Q276 53 302 43L284 55 289 50ZM296 40Q313 24 340 19L314 29ZM342 15L370 8 355 14ZM93 125Q115 110 142 108L127 112 131 112Z"/>
      <path fill="none" stroke="var(--tp-wave, var(--tp-wave-wash))" strokeWidth="0.8" d="M305 53L326 39M337 34Q355 24 385 24M399 19L421 18M106 131L121 124"/>
      <path fill="var(--tp-deep, var(--tp-ink))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="2.4" d="M117 162L145 123 161 115 178 80 202 69 227 32 251 27 264 34 257 48 259 54 249 83 250 95 231 130 225 160 170 183Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M141 143L152 122 163 117 180 81 204 70 228 33 244 32 216 85 194 105 190 122Z"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M164 121L181 90 207 73 190 96 211 78 236 42 214 94 177 128 164 152 141 148Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M177 92L181 81 203 71 228 33 250 28 232 40 222 55 225 45 205 74 188 85 194 78ZM143 140L155 121 176 111 157 127Z"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M186 80L204 69 228 33 250 28 229 36 208 68 214 63ZM162 119L178 86 174 100Z"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M250 34L262 36 255 47 256 54 246 82 247 93 227 116 230 95 220 107 238 69 236 82Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M241 71L254 42 248 62 256 54 242 81ZM216 112L243 85 231 104 233 97Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" d="M174 114L202 78 192 99 203 92 190 110 189 103ZM211 84L244 30 233 54 238 49Z"/>
      <path fill="none" stroke="var(--tp-water, var(--tp-wave-light))" strokeWidth="0.6" d="M189 86L179 100M204 77L185 91M237 39L217 69M230 61L222 79M211 93L176 128M239 88L247 69"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M156 150L190 127 182 140 207 131 212 117 221 112 214 130 201 138 194 147 191 144 178 150ZM195 118L218 97 213 108Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M171 143L185 133 180 140 198 134 184 142 184 139ZM196 116L217 90 207 107Z"/>
      <path fill="none" stroke="var(--tp-water, var(--tp-wave-light))" strokeWidth="0.6" d="M224 53L215 69M197 111L184 126M192 115L187 120M214 111L202 124M234 111L246 94"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="2.2" d="M-864 473C-528 405 -360 259 -186 254Q-13 252 100 189C165 151 235 167 270 103C302 44 380 36 506 74V533H-864Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M-770 448C-483 372 -375 271 -153 260C8 255 61 212 129 188C194 165 242 179 285 112C328 46 426 65 506 99V522H-770Z"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M114 203C203 161 249 192 297 124C335 70 400 74 481 102C414 92 351 94 319 132C256 208 218 170 114 203Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" d="M154 191C293 172 269 148 330 111Q302 135 295 155L308 145Q289 172 232 181L268 164Q245 176 222 177Z"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="1.6" d="M65 206C162 136 238 174 264 104L255 111Q262 91 295 76L288 74Q310 64 324 64L308 63C377 36 435 64 499 73L498 89C407 74 336 50 294 96L301 94Q280 102 267 129L267 121Q252 152 211 159L226 152Q183 171 161 170Q110 178 65 206Z"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M92 192Q144 165 175 165L163 169Q208 159 222 149Q195 162 151 164ZM231 150Q251 134 264 117L254 126Q272 94 296 87Q280 95 267 116L271 114Q252 144 231 150ZM310 76Q352 52 423 69Q346 59 310 76Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M163 164Q200 157 225 145Q199 161 163 164ZM262 109Q277 83 311 79L287 87 295 82ZM344 59Q399 52 448 72Q395 58 344 59Z"/>
      <path fill="none" stroke="var(--tp-foam, var(--tp-on-accent))" strokeWidth="0.95" d="M140 183C228 157 245 177 287 111M235 163C289 144 283 58 385 75M277 137C310 99 311 79 370 79M309 99Q337 71 395 81M389 75Q413 77 468 95M435 80L495 92"/>
      <path fill="none" stroke="var(--tp-mist, var(--tp-accent-wash))" strokeWidth="0.48" d="M213 175Q254 168 273 141M184 177Q235 172 258 145M288 130C311 111 319 79 388 85M257 178C313 157 297 86 420 104"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" d="M261 155C307 120 308 94 357 90C308 100 312 123 261 155ZM340 46Q379 32 432 41Q373 38 340 46ZM326 56L354 48 346 52Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="1.8" d="M4 227Q32 185 72 169C116 151 117 114 157 105Q137 121 150 130C172 146 207 134 233 123Q218 156 168 171L43 214Z"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M18 219Q37 195 71 185C123 169 141 141 157 145Q191 152 215 137Q209 153 134 166Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M59 190Q127 160 137 132Q137 140 147 142C137 135 118 176 59 190Z"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="1.6" d="M32 195C88 159 84 163 120 124Q137 103 166 100L150 113 172 110Q138 126 165 132Q204 140 237 116Q224 136 193 141Q209 141 216 137C205 149 180 145 155 140C116 133 105 170 74 175L81 170Z"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M90 164Q130 109 155 105L140 116 145 115 131 129 131 122ZM139 134Q175 144 209 134Q190 144 170 140L174 141Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M120 144Q131 127 151 130Q137 130 120 144ZM171 136L193 136 183 138Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" d="M121 114Q131 98 157 92L137 101 141 97ZM169 97L180 92 174 99Z"/>
      <path fill="none" stroke="var(--tp-foam, var(--tp-on-accent))" strokeWidth="0.7" d="M100 178Q129 141 154 144M123 162Q146 146 159 148Q187 154 212 143M109 179Q134 158 148 155M191 151L201 149"/>
      <g transform="translate(-34 -8) rotate(-12 105 180)">
        <path fill="var(--tp-deep, var(--tp-ink))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="2.2" d="M15 242L48 206 73 196 80 181 92 176 110 143 139 131 158 137 151 158 158 158 153 176 143 185 146 199 124 231 76 245Z"/>
        <path fill="var(--tp-indigo, var(--tp-accent))" d="M43 222L55 206 76 197 85 183 94 180 112 145 140 133 119 188 98 215Z"/>
        <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M51 211L75 198 82 183 94 177 112 144 139 132 124 151 121 147 106 174 111 160 89 193Z"/>
        <path fill="var(--tp-water, var(--tp-wave-light))" d="M79 193L82 182 94 177 112 144 139 132 117 148 100 175 107 171ZM112 177L129 152 118 174 120 163Z"/>
        <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M100 169L112 144 139 132 125 142 115 146ZM66 206L86 191 81 198Z"/>
        <path fill="var(--tp-indigo, var(--tp-accent))" d="M148 142L156 139 145 164 155 160 136 183 141 172 125 190Z"/>
        <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M128 178L142 150 139 164ZM138 180L153 165 147 176Z"/>
        <path fill="none" stroke="var(--tp-water, var(--tp-wave-light))" strokeWidth="0.65" d="M101 183L115 155M116 188L136 144M70 208L96 190M92 204L109 180"/>
      </g>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="2" d="M-790 468C-441 368 -404 226 -137 262Q-65 253 -22 231C54 206 74 190 139 185C240 177 268 207 336 145C385 100 429 91 509 119V518H-790Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M-552 374C-390 313 -377 262 -229 268C-63 264 -8 223 76 202C153 183 204 202 268 187Q305 181 329 161C269 226 184 187 95 219C-32 265 -163 280 -230 275Q-347 271 -552 374Z"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M-582 401C-386 327 -330 279 -215 281C-118 280 -36 279 102 230C206 193 270 231 345 160C405 103 450 115 495 132C416 124 396 149 369 179C284 276 230 193 83 263C-1 303 -222 291 -307 324Q-378 328 -582 401Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" d="M-190 308C50 277 51 228 198 220C279 216 297 220 355 159Q345 179 315 199Q367 179 394 149C353 221 261 219 184 231C73 248 68 291 -190 308Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M-148 335C57 298 69 271 160 246C237 225 321 262 394 170Q429 126 494 142L492 168C402 166 383 276 254 259C123 242 56 333 -148 335Z"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M48 342C204 222 312 329 438 180Q459 156 492 164V379Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" d="M113 337Q182 278 264 283Q364 290 439 210L415 224 501 161V325Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M211 317C345 275 372 306 498 188L488 215Q394 313 211 317Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M384 307Q463 255 503 246V403H230Z"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="2" d="M-494 342Q-319 252 -205 254C-91 249 -14 232 38 204L29 205Q42 198 58 196L54 193Q80 193 103 185L93 185C115 177 140 173 166 179Q148 172 135 175Q157 165 186 172C255 188 284 175 324 143L320 142Q349 113 376 112L365 109Q405 88 448 99L439 94Q477 93 505 106V135C464 117 431 113 407 120L419 115Q390 118 355 151L359 143C304 208 234 201 212 198L224 196C136 188 86 205 18 227L25 223C-53 258 -154 259 -209 259Q-290 258 -365 290L-353 281Q-441 312 -494 342Z"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M-54 243Q42 220 64 203L46 207Q68 198 104 196L92 199Q122 187 169 188C87 194 24 234 -54 243ZM151 177C176 171 229 196 287 173Q264 184 241 184L271 183C222 196 191 175 151 177ZM273 192Q318 170 340 142L334 146Q363 122 382 119Q352 136 341 151Q318 180 273 192ZM373 113Q424 102 473 116Q447 105 424 105L432 103Q407 100 373 113Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M48 212Q74 202 107 198Q87 199 48 212ZM86 193Q111 181 135 184L114 186 121 187ZM187 190Q233 196 258 190Q226 193 187 190ZM288 181Q313 169 349 131L336 140 342 133Q322 152 288 181ZM371 119Q389 108 421 110Q391 112 371 119Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" d="M116 170L129 167 141 168 126 169ZM294 155Q314 123 362 104Q332 123 326 130L331 124ZM362 101Q396 85 419 92Q397 91 362 101Z"/>
      <path fill="none" stroke="var(--tp-foam, var(--tp-on-accent))" strokeWidth="1" d="M-177 261C7 249 71 181 211 203M24 238C124 193 182 211 220 207M91 223Q141 203 201 209M227 206C377 207 322 88 493 132"/>
      <path fill="none" stroke="var(--tp-mist, var(--tp-accent-wash))" strokeWidth="0.55" d="M-393 308Q-304 266 -213 267C-167 267 -62 251 2 238M-147 270C-40 259 27 234 58 220M-46 263Q17 250 76 224M104 228C198 192 281 249 358 154M273 205Q311 197 334 174M363 152Q401 103 485 135M395 133Q437 114 498 145"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" d="M-120 295C66 263 62 219 188 217C65 223 59 273 -120 295ZM76 243Q116 221 164 221Q123 225 76 243ZM285 217C359 203 359 136 427 135C366 147 356 213 285 217Z"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" d="M-30 233Q36 212 49 181L47 189Q50 181 62 174Q58 190 96 181Q109 176 115 167L115 173Q132 151 157 154Q139 161 141 166Q177 157 193 172L181 169Q207 182 232 181L199 191 89 198 68 205 50 208Z"/>
      <path fill="none" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="1.7" d="M-30 233Q36 212 49 181L47 189Q50 181 62 174Q58 190 96 181Q109 176 115 167L115 173Q132 151 157 154Q139 161 141 166Q177 157 193 172L181 169Q207 182 232 181"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M12 220Q42 206 57 184Q61 191 85 186L64 192 70 188ZM102 183Q123 176 139 162L134 170Q151 164 164 166Q139 169 118 182L124 176Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M16 222Q38 205 74 196Q54 205 16 222ZM97 190Q117 182 143 182L119 186 122 184ZM140 173Q162 162 185 177L168 170 175 175Q161 168 140 173Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" d="M119 159L129 150 141 150 130 153ZM42 175L51 167 49 173ZM157 150L169 149 176 152Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M-594 434C-422 369 -354 312 -215 313Q-9 317 115 263C188 231 255 269 310 254C358 241 377 182 493 166V490H-594Z"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M-131 379Q99 241 227 277C309 300 337 228 456 189L497 185V489H-131Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M84 329Q154 272 220 288C333 316 349 228 480 206Q405 223 373 268Q304 331 213 306Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" d="M290 327C373 291 366 263 489 252L487 350Z"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="1.8" d="M-464 391Q-346 338 -263 331C-94 310 -13 329 90 268L77 272Q106 250 137 250L135 247Q163 241 206 249C303 267 347 230 366 209Q346 221 321 223C357 211 366 183 412 172L393 173Q449 144 499 157L503 192C401 184 368 264 274 279Q293 279 311 275C268 295 220 268 174 267L182 271C102 251 69 314 -99 327Q-325 332 -464 391Z"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M17 302Q91 268 119 257L108 265Q135 253 158 255Q120 255 92 272L102 264ZM160 253C234 248 274 285 355 227Q343 238 326 248Q372 230 386 198Q385 208 376 218C411 177 466 166 504 173C400 181 369 253 301 259L319 255C254 282 209 251 160 253Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M217 270Q264 277 277 272Q254 281 217 270ZM362 208L386 193 374 204 378 198ZM404 185Q450 158 493 165L452 166Z"/>
      <path fill="var(--tp-deep, var(--tp-ink))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="1.3" d="M-381 463C-19 300 58 258 201 296C324 329 377 218 505 221V520H-381Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="1.8" d="M-258 389C-99 318 37 248 178 282C232 295 273 303 322 277C278 310 242 310 177 302Q95 293 65 321L-254 407Z"/>
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M-184 354Q20 257 141 278C65 275 54 310 -37 321L-7 312Q-63 315 -184 354Z"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" stroke="var(--tp-deep, var(--tp-ink))" strokeWidth="1.4" d="M-216 362C-35 308 16 252 155 274L143 269Q163 269 198 284L189 277C219 290 261 301 300 287C275 300 251 305 219 298L227 302C202 295 170 280 137 282L145 285Q72 273 -24 318Z"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M21 299Q90 262 160 280Q98 268 21 299ZM164 278Q213 289 223 296Q174 280 164 278Z"/>
      <path fill="none" stroke="var(--tp-mist, var(--tp-accent-wash))" strokeWidth="0.7" d="M-311 348Q-141 321 -54 320M134 241C210 211 274 267 351 195M205 237Q288 244 341 205M117 293Q154 286 214 300M56 306Q100 287 133 287M295 297C372 269 413 187 489 201M324 304Q420 210 496 214"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" d="M261 311C362 303 366 193 501 192C397 190 334 302 261 311ZM2 319L70 295 60 301ZM362 283Q410 246 469 234Q405 251 362 283Z"/>
      <path fill="var(--tp-foam, var(--tp-on-accent))" d="M-359 312Q-268 269 -149 275Q-258 277 -359 312ZM-393 341Q-287 303 -214 305Q-291 308 -393 341ZM-170 307Q-31 291 15 272Q-15 289 -170 307Z"/>
      <path fill="none" stroke="var(--tp-mist, var(--tp-accent-wash))" strokeWidth=".7" d="M-437 337Q-319 290 -243 286M-328 315Q-202 273 -45 273M-357 340Q-265 311 -188 308M-157 315L-69 299M-203 323Q-112 319 -56 307"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M94 350Q187 287 289 319Q198 306 94 350ZM288 353Q359 281 447 278C347 311 396 315 288 353Z"/>
    </svg>
  );
}
