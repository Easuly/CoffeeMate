// 설정 화면 마크업 (boot.js가 창 이름이 settings일 때 그려 넣음)
export const SETTINGS_HTML = `
<div class="app">
  <nav class="side">
    <div class="brand"><img class="logo" src="favicon.png" alt=""><div><b>CoffeeMate</b><small>퇴근까지 함께</small></div></div>
    <button class="nav on" data-tab="character"><i>🖼</i>캐릭터</button>
    <button class="nav" data-tab="rig"><i>🦴</i>부위 인식</button>
    <button class="nav" data-tab="time"><i>⏰</i>근무 시간</button>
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
            <button class="btn ghost" id="btnClear">캐릭터 지우기</button>
          </div>
          <div class="steps" id="steps">
            <div data-step="bg">배경 지우기</div><div data-step="sil">실루엣·색 분석</div><div data-step="ai">로컬 AI 관절 인식</div><div data-step="fit">관절 다듬기</div>
          </div>
          <p class="status" id="charStatus"></p>
          <div class="assess" id="assess" hidden>
            <div class="assessHead"><span class="score" id="assessScore"></span><span id="assessLabel"></span></div>
            <ul id="assessIssues"></ul>
            <button class="btn" id="btnRedraw">✨ 리깅용으로 다시 그리기</button>
            <span class="note" id="redrawNote">같은 캐릭터를 정면·팔다리가 잘 보이는 자세로 AI가 다시 그려요 (온라인 AI 키 필요)</span>
          </div>
        </div>
      </div>
      <div class="card">
        <h3>포즈 미리보기 <small>시간대에 따라 알아서 바뀌어요 · 누르면 화면 캐릭터에도 적용</small></h3>
        <div class="gallery" id="gallery"></div>
      </div>
    </section>

    <!-- 부위 인식 -->
    <section class="tab" id="tab-rig">
      <header><h1>부위 인식</h1><p>색칠된 영역이 함께 움직이는 부위예요. 점을 끌어서 관절 위치를 고칠 수 있어요.</p></header>
      <div class="rigWrap">
        <div class="card editorCard">
          <canvas id="editor"></canvas>
          <div class="tip" id="tip"></div>
        </div>
        <div class="rigSide">
          <div class="card">
            <h3>다시 인식</h3>
            <div class="row"><button class="btn" id="btnAuto">로컬 AI로 다시 찾기</button><button class="btn ghost" id="btnOnline" title="온라인 AI 탭에 키가 있어야 해요">온라인 AI</button></div>
            <p class="note" id="rigInfo"></p>
          </div>
          <div class="card">
            <h3>부위</h3>
            <label class="sw"><input type="checkbox" id="hasArms"><span></span>팔 있음</label>
            <label class="sw"><input type="checkbox" id="hasLegs"><span></span>다리 있음</label>
            <label class="sw"><input type="checkbox" id="showParts" checked><span></span>부위 색으로 보기</label>
            <div class="legend" id="legend"></div>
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
      <div class="card form">
        <label>출근<input type="time" data-cfg="work_start"></label>
        <label>퇴근<input type="time" data-cfg="work_end"></label>
        <label>점심 시작<input type="time" data-cfg="lunch_start"></label>
        <label>점심 끝<input type="time" data-cfg="lunch_end"></label>
        <div class="full"><span class="lbl">근무 요일</span><div class="chips" id="days"></div></div>
      </div>
      <div class="card"><h3>지금 상태</h3><p class="big" id="nowStatus"></p>
        <div class="row offRow" id="offRow" hidden><span class="note" id="offText"></span><button class="btn ghost" id="btnOffReset">원래 퇴근 시간으로</button></div>
        <p class="note">캐릭터 아래 퇴근 태그에 마우스를 올리면 퇴근 시간을 ±10분·±1시간씩 바꿀 수 있어요. 이번에 켜져 있는 동안만 적용되고, 위의 기본 퇴근 시간은 바뀌지 않아요.</p></div>
    </section>

    <!-- 표시 -->
    <section class="tab" id="tab-display">
      <header><h1>표시</h1><p>캐릭터 크기, 움직임, 말풍선 같은 화면 설정이에요.</p></header>
      <div class="card form">
        <label class="full">캐릭터 크기 <b id="sizeVal"></b><input type="range" min="90" max="300" step="5" data-cfg="size"></label>
        <label class="full">불투명도 <b id="opVal"></b><input type="range" min="0.3" max="1" step="0.05" data-cfg="opacity"></label>
        <label>포즈 바뀌는 주기 (분)<input type="number" min="1" max="60" data-cfg="pose_interval_min"></label>
      </div>
      <div class="card">
        <label class="sw"><input type="checkbox" data-cfg="motion"><span></span>잔잔하게 움직이기 <small>숨쉬기·타자·커피 한 모금 같은 작은 동작</small></label>
        <label class="sw"><input type="checkbox" data-cfg="bubble_always"><span></span>말풍선 항상 표시 <small>끄면 마우스를 올리거나 포즈가 바뀔 때만</small></label>
        <label class="sw"><input type="checkbox" data-cfg="always_on_top"><span></span>항상 다른 창 위에</label>
        <label class="sw"><input type="checkbox" data-cfg="locked"><span></span>위치 잠금 <small>드래그로 안 움직이게</small></label>
        <label class="sw" id="autostartRow"><input type="checkbox" id="autostart"><span></span>Windows 시작할 때 자동 실행</label>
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
      <div class="card"><p class="note">· <b>리깅용으로 다시 그리기</b>: 같은 캐릭터를 정면·A자 자세로 새로 그려요 (이미지 1장 요금).<br>· '부위 인식' 탭의 <b>온라인 AI</b> 버튼: 관절 위치만 찾아요 (요청 1번).<br>· 로컬 AI가 잘 못 잡는 독특한 캐릭터에 써보세요.<br>· 키는 이 PC에만 저장돼요.</p></div>
    </section>
  </main>
</div>
<div class="modal" id="redrawModal" hidden>
  <div class="modalCard">
    <h2>어느 그림으로 쓸까요?</h2>
    <p class="note">다시 그린 그림은 디테일이 조금 달라질 수 있어요. 마음에 드는 쪽을 골라주세요.</p>
    <div class="compare">
      <figure><canvas id="cmpOld" width="300" height="300"></canvas><figcaption>지금 그림 <b id="cmpOldScore"></b></figcaption></figure>
      <figure><canvas id="cmpNew" width="300" height="300"></canvas><figcaption>다시 그린 그림 <b id="cmpNewScore"></b></figcaption></figure>
    </div>
    <div class="row end">
      <button class="btn ghost" id="btnKeep">지금 그림 유지</button>
      <button class="btn" id="btnAgain">한 번 더 그리기</button>
      <button class="btn primary" id="btnUseNew">다시 그린 그림 쓰기</button>
    </div>
  </div>
</div>
<div class="busy" id="busy"><div class="spinner"></div><span id="busyText">처리 중…</span></div>
`;
