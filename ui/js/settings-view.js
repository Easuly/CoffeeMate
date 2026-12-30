// 설정 화면 마크업 (boot.js가 창 이름이 settings일 때 그려 넣음)
export const SETTINGS_HTML = `
<div class="app">
  <nav class="side">
    <div class="brand"><img class="logo" src="favicon.png" alt=""><div><b>CoffeeMate</b><small>퇴근까지 함께</small></div></div>
    <button class="nav on" data-tab="character"><i>🖼</i>캐릭터</button>
    <button class="nav" data-tab="rig"><i>🦴</i>부위 인식</button>
    <button class="nav" data-tab="time"><i>⏰</i>근무 시간</button>
    <button class="nav" data-tab="remind"><i>🔔</i>알림</button>
    <button class="nav" data-tab="bubble"><i>💬</i>말풍선</button>
    <button class="nav" data-tab="display"><i>✨</i>표시</button>
    <button class="nav" data-tab="ai"><i>🔑</i>온라인 AI</button>
    <div class="grow"></div>
    <div class="saved" id="saved">자동 저장됨</div>
    <div class="ver" id="ver"></div>
  </nav>

  <main>
    <!-- 캐릭터 -->
    <section class="tab on" id="tab-character">
      <header><h1>캐릭터</h1><p>이미지 한 장만 넣으면 머리·몸통·팔·다리를 알아서 찾아 움직여요.</p></header>
      <div class="card drop" id="drop">
        <div class="src"><canvas id="srcCv" width="320" height="320"></canvas><div class="srcEmpty" id="srcEmpty">이미지 없음</div></div>
        <div class="dropInfo">
          <h2>캐릭터 이미지 넣기</h2>
          <p>여기로 끌어다 놓거나 버튼을 눌러 고르세요.<br>정면으로 서 있는 그림일수록 잘 인식돼요. (PNG·JPG·WEBP)</p>
          <div class="row">
            <label class="btn primary">이미지 고르기<input type="file" id="file" accept="image/*" hidden></label>
            <button class="btn" id="btnMask" title="자동으로 지운 배경을 펜으로 고쳐요">🖌 배경 다듬기</button>
            <button class="btn ghost" id="btnClear">캐릭터 지우기</button>
          </div>
          <div class="steps" id="steps">
            <div data-step="bg">배경 지우기</div><div data-step="sil">실루엣·색 분석</div><div data-step="ai">로컬 AI 관절 인식</div><div data-step="fit">관절 다듬기</div>
          </div>
          <p class="status" id="charStatus"></p>
          <div class="row recogRow" id="recogRow" hidden>
            <label class="sw"><input type="checkbox" id="showRecog" checked><span></span>인식한 부위를 색으로 보기</label>
            <button class="btn ghost small" id="goRig">틀린 곳 칠해서 고치기 →</button>
          </div>
          <div class="assess" id="assess" hidden>
            <div class="assessHead"><span class="score" id="assessScore"></span><span id="assessLabel"></span></div>
            <ul id="assessIssues"></ul>
            <button class="btn" id="btnRedraw">✨ 리깅용으로 다시 그리기</button>
            <span class="note" id="redrawNote">같은 캐릭터를 정면·팔다리가 잘 보이는 자세로 AI가 다시 그려요 (온라인 AI 키 필요)</span>
          </div>
        </div>
      </div>
      <div class="card">
        <h3>저장한 캐릭터 <small>눌러서 바꿔 끼우기 · 👯 같이 띄우기(4마리까지) · 파일로 내보내서 다른 PC로 옮기기</small></h3>
        <div class="row libBar">
          <input type="text" id="libName" placeholder="이름 (비우면 '캐릭터 N')" maxlength="30">
          <button class="btn primary" id="libSave">💾 지금 캐릭터 저장</button>
          <label class="btn ghost">⬆ 파일에서 불러오기<input type="file" id="libImport" accept=".coffeemate,application/json" hidden></label>
        </div>
        <div class="library" id="library"></div>
        <p class="note" id="libNote"></p>
      </div>
      <div class="card">
        <h3>포즈 미리보기 <small>시간대에 따라 알아서 바뀌어요 · 누르면 화면 캐릭터에도 적용</small></h3>
        <div class="gallery" id="gallery"></div>
      </div>
    </section>

    <!-- 부위 인식 -->
    <section class="tab" id="tab-rig">
      <header><h1>부위 인식</h1><p>칠한 색이 곧 부위예요. 오른쪽에서 부위를 고르고 그림 위에 칠하면, 관절은 칠한 모양에 맞춰 알아서 잡혀요.</p></header>
      <div class="rigWrap">
        <div class="editorCol">
          <div class="card editorCard">
            <canvas id="editor"></canvas>
            <div class="tip" id="tip"></div>
          </div>
          <div class="smartTip" id="smartTip" hidden>✨ <b>스마트 그리기</b>가 켜져 있어요. 부위를 고르고 대충 동그라미를 그리면, 그 안에서 그 부위로 보이는 곳만 알아서 칠해요. 인식이 약할 수 있으니, <b>체크를 풀면</b> 붓으로 자세하게 원하는 대로 칠할 수 있어요. <i>(눌러서 닫기)</i></div>
          <div class="card toolCard">
            <div class="toolHead">
              <span class="modeLabel" id="modeLabel"></span>
              <div class="zoomBox" title="휠: 확대·축소 / 오른쪽 버튼·Space+드래그: 이동">
                <button class="btn ghost small" id="zoomOut">−</button><b id="zoomVal">100%</b><button class="btn ghost small" id="zoomIn">+</button><button class="btn ghost small" id="zoomFit">맞춤</button>
              </div>
            </div>
            <div class="toolSec" id="brushRow">
              <span class="secT">붓 크기</span>
              <input type="range" id="brushSize" min="4" max="80" step="2" value="20"><b id="brushSizeVal">20px</b>
            </div>
            <div class="toolSec opts">
              <span class="secT">칠하는 방식</span>
              <div class="optGrid">
                <label class="sw optSw" id="smartLabel"><input type="checkbox" id="smartDraw" checked><span></span><div><b>스마트 그리기</b><small>대충 동그라미를 그리면 부위로 보이는 곳만</small></div></label>
                <label class="sw optSw"><input type="checkbox" id="snapLine" checked><span></span><div><b>선 안에서만</b><small>붓이 테두리 선 밖으로 안 번짐</small></div></label>
              </div>
            </div>
            <div class="toolSec btns">
              <button class="btn ghost small" id="paintUndo" title="Ctrl+Z">↶ 되돌리기</button>
              <button class="btn ghost small" id="paintClear" title="지금 칠한 걸 버리고 자동 인식 결과로 다시 칠해요">⟲ 자동으로 다시 칠하기</button>
            </div>
          </div>
        </div>
        <div class="rigSide">
          <div class="card">
            <h3>칠할 부위</h3>
            <label class="sw"><input type="checkbox" id="stretchOn"><span></span>관절을 늘려서 움직이기 <small>끄면 부위를 잘라서 돌려요</small></label>
            <label class="sw"><input type="checkbox" id="showParts" checked><span></span>부위 색으로 보기</label>
            <div class="partList" id="partList"></div>
            <button class="btn ghost small findApp" id="findApp">🔎 귀·꼬리 자동 찾기</button>
            <p class="note" id="appNote"></p>
          </div>
          <div class="card">
            <h3>눈</h3>
            <label class="sw"><input type="checkbox" id="blinkOn"><span></span>눈 깜빡이기</label>
            <label class="penSize full">눈꺼풀 크기 <input type="range" id="eyeScale" min="0.6" max="1.8" step="0.05"><b id="eyeScaleVal"></b></label>
            <p class="note" id="eyeInfo"></p>
          </div>
          <div class="card">
            <h3>다시 인식</h3>
            <div class="row"><button class="btn" id="btnAuto">로컬 AI로 다시 찾기</button><button class="btn ghost" id="btnOnline" title="온라인 AI 탭에 키가 있어야 해요">온라인 AI</button></div>
            <p class="note" id="rigInfo"></p>
          </div>
          <div class="card">
            <h3>미리보기</h3>
            <select id="previewPose"></select>
            <canvas id="rigPreview"></canvas>
          </div>
        </div>
      </div>
    </section>

    <!-- 근무 시간 -->
    <section class="tab" id="tab-time">
      <header><h1>근무 시간</h1><p>캐릭터 아래에 퇴근까지 남은 시간이 표시돼요. 퇴근 시간이 되면 '퇴근!' 포즈로 바뀌어요.</p></header>
      <div class="card"><label class="sw big"><input type="checkbox" data-cfg="work_enabled"><span></span>근무 시간 기능 사용 <small>끄면 퇴근 시간 표시·남은 시간·퇴근 포즈·시간 조정이 모두 꺼지고, 캐릭터만 자유롭게 지내요</small></label></div>
      <div class="workOnly">
      <div class="card form">
        <label>출근<input type="time" data-cfg="work_start"></label>
        <label>퇴근<input type="time" data-cfg="work_end"></label>
        <label>점심 시작<input type="time" data-cfg="lunch_start"></label>
        <label>점심 끝<input type="time" data-cfg="lunch_end"></label>
        <div class="full"><span class="lbl">근무 요일</span><div class="chips" id="days"></div></div>
      </div>
      <div class="card"><h3>지금 상태</h3><p class="big" id="nowStatus"></p>
        <div class="row offRow" id="offRow" hidden><span class="note" id="offText"></span><button class="btn ghost" id="btnOffReset">원래 퇴근 시간으로</button></div>
        <label class="sw"><input type="checkbox" data-cfg="show_tag"><span></span>캐릭터 아래(발밑) 퇴근 시간 표시</label>
        <p class="note">캐릭터 아래 퇴근 태그에 마우스를 올리면 퇴근 시간을 ±10분·±1시간씩 바꿀 수 있어요. 이번에 켜져 있는 동안만 적용되고, 위의 기본 퇴근 시간은 바뀌지 않아요.</p></div>
      </div>
    </section>

    <!-- 말풍선 -->
    <section class="tab" id="tab-bubble">
      <header><h1>말풍선</h1><p>캐릭터 위에 뜨는 말풍선을 언제, 어떻게 보여줄지 정해요.</p></header>
      <div class="card">
        <label class="sw big"><input type="checkbox" data-cfg="bubble_enabled"><span></span><b>말풍선 표시</b> <small>끄면 말풍선을 띄우지 않아요 (처음 안내·업데이트 알림은 예외)</small></label>
      </div>
      <div class="card bubblePreviewCard">
        <div class="bubblePreview"><div class="pvBubble" id="pvBubble">퇴근까지 2시간 13분<br>커피 수혈 중</div></div>
        <button class="btn ghost" id="pvReplay">▶ 다시 보기</button>
      </div>
      <div class="card">
        <h3>언제 보일까요</h3>
        <label class="sw"><input type="checkbox" data-cfg="bubble_always"><span></span>항상 보이기</label>
        <label class="sw"><input type="checkbox" data-cfg="bubble_on_hover"><span></span>캐릭터에 마우스를 올리면 보이기</label>
        <label class="sw"><input type="checkbox" data-cfg="bubble_on_pose"><span></span>포즈가 바뀔 때 한마디</label>
        <label class="sw"><input type="checkbox" data-cfg="bubble_show_time"><span></span>말풍선에 퇴근까지 남은 시간 보이기 <small>꺼도 캐릭터 아래 태그에는 계속 보여요</small></label>
      </div>
      <div class="card form">
        <label class="full">보여주는 시간 <b id="bubSecVal"></b><input type="range" min="2" max="20" step="1" data-cfg="bubble_seconds"></label>
        <label class="full">글자 크기 <b id="bubFontVal"></b><input type="range" min="11" max="18" step="1" data-cfg="bubble_font"></label>
        <label>글씨체<select data-cfg="bubble_family" id="bubFamily"></select></label>
        <label>나오는 방식<select data-cfg="bubble_anim" id="bubAnim"></select></label>
      </div>
      <div class="card">
        <h3>포즈별 한마디 <small>한 줄에 하나씩 · 비워 두면 기본 문구</small></h3>
        <div class="comments" id="comments"></div>
      </div>
    </section>

    <!-- 알림 -->
    <section class="tab" id="tab-remind">
      <header><h1>알림</h1><p>캐릭터가 폴짝 뛰면서 말풍선으로 알려줘요. 말풍선을 꺼 놨어도 알림은 보여요.</p></header>
      <div class="card">
        <label class="sw"><input type="checkbox" data-cfg="remind_water"><span></span>물 마시기 알림</label>
        <label class="sw"><input type="checkbox" data-cfg="remind_stretch"><span></span>스트레칭 알림</label>
      </div>
      <div class="card form">
        <label>물 마시기: 몇 분마다<input type="number" min="5" max="480" data-cfg="remind_water_min"></label>
        <label>스트레칭: 몇 분마다<input type="number" min="5" max="480" data-cfg="remind_stretch_min"></label>
      </div>
      <div class="card">
        <h3>정해둔 시각 알림 <small>한 줄에 하나씩, "시:분 내용" (매일)</small></h3>
        <textarea id="remindCustom" class="remindBox" rows="6" placeholder="11:50 점심 메뉴 정하기&#10;14:00 주간 회의&#10;16:50 업무 보고 올리기"></textarea>
        <p class="note" id="remindNote"></p>
        <button class="btn ghost small" id="remindTest">🔔 알림 시험해 보기</button>
      </div>
    </section>

    <!-- 표시 -->
    <section class="tab" id="tab-display">
      <header><h1>표시</h1><p>캐릭터 크기, 움직임, 말풍선 같은 화면 설정이에요.</p></header>
      <div class="card form">
        <label class="full">캐릭터 크기 <b id="sizeVal"></b><input type="range" min="80" max="400" step="5" data-cfg="size"></label>
        <p class="note">캐릭터 위에서 Ctrl + 마우스 휠로도 바로 키우고 줄일 수 있어요. 오른쪽 클릭 메뉴에도 있어요.</p>
        <label class="full">불투명도 <b id="opVal"></b><input type="range" min="0.3" max="1" step="0.05" data-cfg="opacity"></label>
        <label>포즈 바뀌는 주기 (분)<input type="number" min="1" max="60" data-cfg="pose_interval_min"></label>
      </div>
      <div class="card">
        <label class="sw"><input type="checkbox" data-cfg="motion"><span></span>애니메이션 실행 <small>숨쉬기·타자·커피 한 모금·눈 깜빡임 같은 움직임. 끄면 포즈만 바뀌고 가만히 있어요</small></label>
        <label class="sw"><input type="checkbox" data-cfg="show_tag"><span></span>퇴근 시간 표시 <small>캐릭터 아래 남은 시간 표시. 끄면 시간 조정(±10분·1시간)도 숨겨져요</small></label>
        <label class="sw"><input type="checkbox" data-cfg="touch"><span></span>만지면 반응하기 <small>볼·배 잡아당기기, 귀·꼬리·머리 톡 건드리기 (눈 깜빡임은 부위 인식 탭)</small></label>
        <label class="sw"><input type="checkbox" data-cfg="always_on_top"><span></span>항상 다른 창 위에</label>
        <label class="sw"><input type="checkbox" data-cfg="locked"><span></span>위치 잠금 <small>드래그로 안 움직이게</small></label>
        <label class="sw" id="autostartRow"><input type="checkbox" id="autostart"><span></span><i id="autostartText" style="font-style:normal">Windows 시작할 때 자동 실행</i></label>
        <p class="note">캐릭터 조작: 드래그 = 이동 · 클릭 = 한마디 · 더블클릭 = 포즈 바꾸기 · 우클릭 = 메뉴</p>
      </div>
    </section>

    <!-- 온라인 AI -->
    <section class="tab" id="tab-ai">
      <header><h1>온라인 AI <span class="badge">선택</span></h1><p>없어도 돼요. 기본 인식은 앱 안에 들어 있는 로컬 AI로 인터넷 없이 해요.</p></header>
      <div class="card form">
        <label class="full">OpenRouter API 키<input type="password" data-cfg="api_key" placeholder="sk-or-…"></label>
        <label class="full">관절 인식 모델<input type="text" data-cfg="vision_model"></label>
        <label class="full">다시 그리기 모델 <small>(이미지를 만들 수 있는 모델)</small><input type="text" data-cfg="image_model"></label>
      </div>
      <p class="status" id="aiHint"></p>
      <div class="card"><p class="note">· <b>리깅용으로 다시 그리기</b>: 같은 캐릭터를 정면·A자 자세로 새로 그려요 (이미지 1장 요금).<br>· '부위 인식' 탭의 <b>온라인 AI</b> 버튼: 관절 위치만 찾아요 (요청 1번).<br>· 로컬 AI가 잘 못 잡는 독특한 캐릭터에 써보세요.<br>· 키는 이 PC에만 저장돼요.</p></div>
    </section>
  </main>
</div>
<div class="modal" id="maskModal" hidden>
  <div class="modalCard wide">
    <div class="maskHead">
      <div><h2>배경 다듬기</h2><p class="note">잘못 지워진 곳은 <b>살리기</b>, 남은 배경은 <b>지우기</b>로 칠하세요. 흐리게 보이는 곳이 지워진 부분이에요.</p></div>
    </div>
    <div class="maskTools">
      <button class="btn tool" id="penKeep">🖌 살리기</button>
      <button class="btn tool" id="penErase">🧽 지우기</button>
      <button class="btn tool" id="penSmart" title="대충 둘러싸면 선을 가까운 경계에 맞춰서 지우거나 살려요">✨ 스마트</button>
      <label class="penSize">크기 <input type="range" id="penSize" min="4" max="120" step="2"><b id="penSizeVal"></b></label>
      <div class="grow"></div>
      <div class="zoomBox" title="휠: 확대·축소 / 오른쪽 버튼·Space+드래그: 이동 / 0: 맞춤">
        <button class="btn ghost small" id="maskZoomOut">−</button><b id="maskZoomVal">100%</b><button class="btn ghost small" id="maskZoomIn">+</button><button class="btn ghost small" id="maskZoomFit">맞춤</button>
      </div>
      <button class="btn ghost" id="penUndo" title="Ctrl+Z">↶ 되돌리기</button>
      <button class="btn ghost" id="penReset">자동 결과로</button>
    </div>
    <p class="note maskSmartNote" id="maskSmartNote"></p>
    <div class="maskWrap"><canvas id="maskCv"></canvas><div class="maskCursor" id="maskCursor"></div></div>
    <div class="row end">
      <span class="note grow">휠 확대·축소 · 오른쪽 버튼(또는 Space)+드래그 이동 · 0 맞춤 · Ctrl+Z 되돌리기 · [ ] 펜 크기</span>
      <button class="btn ghost" id="maskCancel">취소</button>
      <button class="btn primary" id="maskApply">적용하기</button>
    </div>
  </div>
</div>
<div class="modal" id="redrawModal" hidden>
  <div class="modalCard">
    <h2>어느 그림으로 쓸까요?</h2>
    <p class="note">다시 그린 그림은 디테일이 조금 달라질 수 있어요. 마음에 드는 쪽을 골라주세요.</p>
    <div class="compare">
      <figure><canvas id="cmpOld" width="300" height="300"></canvas><figcaption>지금 그림 <b id="cmpOldScore"></b></figcaption></figure>
      <figure><canvas id="cmpNew" width="300" height="300"></canvas><figcaption>새 그림 <b id="cmpNewScore"></b></figcaption></figure>
    </div>
    <div class="row end">
      <button class="btn ghost" id="btnKeep">지금 그림 유지</button>
      <button class="btn" id="btnAgain">한 번 더 그리기</button>
      <button class="btn primary" id="btnUseNew">새 그림 쓰기</button>
    </div>
  </div>
</div>
<div class="busy" id="busy"><div class="spinner"></div><span id="busyText">처리 중…</span></div>
`;
